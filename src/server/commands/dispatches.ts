import type { Actor } from "@/domain/actor";
import { judgeReport, virtualPosition, type Evidence, type ReportLocation } from "@/domain/report";
import { addDays, kstDate } from "@/domain/schedule";
import type { Status } from "@/domain/status";
import { now } from "../clock";
import { finishIfDone } from "./orders";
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

/** 정산 확정. 정산 1건과 운송료 원장을 만들고, 남은 배차가 없으면 주문을 종료한다. */
export async function settleDispatch(context: Context, actor: Actor, id: number): Promise<number> {
  const { tx } = context;
  const { orderId } = await transition(context, { action: "dispatch.settle", actor, id });
  const [dispatch] = await tx.query<{ fare: number; driver_id: string; payee_org_id: string | null; payer: string; terms: number }>(
    `SELECT d.fare, d.driver_id, d.payee_org_id, o.shipper_org_id AS payer, g.payment_terms_days AS terms
     FROM dispatches d JOIN orders o ON o.id = d.order_id JOIN organizations g ON g.id = o.shipper_org_id WHERE d.id = $1`,
    [id],
  );
  const { fare, driver_id, payee_org_id, payer, terms } = dispatch!;
  const at = now();
  const initial: Status<"settlement"> = "UNPAID";
  const [settlement] = await tx.query<{ id: number }>(
    `INSERT INTO settlements (dispatch_id, payer_org_id, payee_user_id, payee_org_id, due_on, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [id, payer, payee_org_id ? null : driver_id, payee_org_id, addDays(kstDate(at), terms), initial, at],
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
