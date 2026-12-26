import type { Actor } from "@/domain/actor";
import { judgeReport, virtualPosition, type Evidence, type ReportLocation } from "@/domain/report";
import { addDays, kstDate } from "@/domain/schedule";
import type { Status } from "@/domain/status";
import { now } from "../clock";
import { reassign } from "./offers";
import { expireIfStarted, finishIfDone, reopenIfVacant } from "./orders";
import { OF_PAYEE, lockPayee } from "./accounts";
import type { Context } from "./perform";
import { transition } from "./transition";

/** 완료 보고. 위치나 증빙이 정상이 아니면 막지 않고 '확인 필요'로 분류한다. */
export async function reportDispatch(context: Context, actor: Actor, id: number, location: ReportLocation, evidence: Evidence[]): Promise<Status> {
  const { tx } = context;
  const { to } = await transition(context, {
    action: "dispatch.report",
    actor,
    id,
    decide: async () => {
      const [site] = await tx.query<{ x: number; y: number }>(
        `SELECT s.x, s.y FROM dispatches d JOIN orders o ON o.id = d.order_id JOIN sites s ON s.id = o.unloading_site_id WHERE d.id = $1`,
        [id],
      );
      const position = virtualPosition(location, site!);
      const verdict = judgeReport(position?.distance ?? null, evidence);
      await tx.query(
        `INSERT INTO completion_reports (dispatch_id, round, location, x, y, distance_m, evidence, verdict, created_at)
         VALUES ($1, (SELECT coalesce(max(round), 0) + 1 FROM completion_reports WHERE dispatch_id = $1), $2, $3, $4, $5, $6, $7, $8)`,
        [id, location, position?.x ?? null, position?.y ?? null, position?.distance ?? null, evidence, verdict === "REPORTED" ? "NORMAL" : "NEEDS_REVIEW", now()],
      );
      return verdict;
    },
  });
  return to;
}

/**
 * 확정된 배차를 취소하거나 운행을 시작한 배차를 회수하고, 빈자리를 되돌린다. 그 뒤는 전이표가 정한다.
 * 시작 시각 전이면 다시 모집해 재배정하고, 지났거나 직접 마감한 주문이면 그대로 두거나 종료한다.
 */
export async function releaseDispatch(
  context: Context,
  action: "dispatch.cancel" | "dispatch.revoke",
  actor: Actor,
  id: number,
  reason: string | null,
): Promise<void> {
  const { orderId } = await transition(context, { action, actor, id, reason });
  await context.tx.query("UPDATE orders SET remaining_count = remaining_count + 1 WHERE id = $1", [orderId]);
  await reopenIfVacant(context, orderId);
  await expireIfStarted(context, orderId);
  await reassign(context, orderId);
  await finishIfDone(context, orderId);
}

/**
 * 완료를 확인하고 바로 정산을 확정한다. 배출자의 확인, 관리자의 대리 확인과 정상 처리가 모두 여기를 거친다.
 * 정산 1건과 운송료 원장을 만들고, 남은 배차가 없으면 주문을 종료한다. 주문을 먼저 잠그고 받는 쪽을 잠근다.
 */
export async function confirmAndSettle(
  context: Context,
  action: "dispatch.confirm" | "dispatch.confirmFor" | "dispatch.approve",
  actor: Actor,
  id: number,
  reason: string | null,
): Promise<number> {
  const { tx } = context;
  const { orderId } = await transition(context, { action, actor, id, reason });
  const [dispatch] = await tx.query<{ fare: number; driver_id: string; payee_org_id: string | null; payer: string; terms: number }>(
    `SELECT d.fare, d.driver_id, d.payee_org_id, o.shipper_org_id AS payer, g.payment_terms_days AS terms
     FROM dispatches d JOIN orders o ON o.id = d.order_id JOIN organizations g ON g.id = o.shipper_org_id WHERE d.id = $1`,
    [id],
  );
  const { fare, driver_id, payee_org_id, payer, terms } = dispatch!;
  const at = now();
  const payee = { userId: payee_org_id ? null : driver_id, orgId: payee_org_id };
  // 계좌가 바뀐 뒤 처음 확정하는 정산 1건에만 '계좌 변경됨'을 표시한다.
  await lockPayee(tx, payee);
  const [changed] = await tx.query(
    `UPDATE payout_accounts SET warn_next_settlement = false WHERE ${OF_PAYEE} AND status = 'ACTIVE' AND warn_next_settlement RETURNING id`,
    [payee.userId, payee.orgId],
  );
  const initial: Status<"settlement"> = "UNPAID";
  const [settlement] = await tx.query<{ id: number }>(
    `INSERT INTO settlements (dispatch_id, payer_org_id, payee_user_id, payee_org_id, due_on, status, account_changed, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [id, payer, payee.userId, payee.orgId, addDays(kstDate(at), terms), initial, Boolean(changed), at],
  );
  await tx.query("INSERT INTO ledger_entries (settlement_id, kind, amount, created_by, created_at) VALUES ($1, 'FARE', $2, $3, $4)", [
    settlement!.id,
    fare,
    actor.id,
    at,
  ]);
  await finishIfDone(context, orderId);
  return settlement!.id;
}
