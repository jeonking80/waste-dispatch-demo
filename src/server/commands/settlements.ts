import type { Actor } from "@/domain/actor";
import { adjustmentProblem, paymentProblem, statusForBalance, type Balance } from "@/domain/money";
import { won } from "@/domain/format";
import { kstDate } from "@/domain/schedule";
import type { Status } from "@/domain/status";
import { now } from "../clock";
import type { Queryable } from "../db/types";
import { traceHeadline } from "../demo/trace";
import { OF_PAYEE, lockPayee, noteAccountChanged } from "./accounts";
import { CommandError } from "./error";
import { finishIfDone } from "./orders";
import type { Context } from "./perform";
import { transition } from "./transition";

async function balanceOf(tx: Queryable, id: number): Promise<Balance> {
  const [row] = await tx.query<Balance>(
    `SELECT (SELECT coalesce(sum(amount), 0)::bigint FROM ledger_entries WHERE settlement_id = $1) AS total,
            (SELECT coalesce(sum(amount), 0)::bigint FROM payments WHERE settlement_id = $1 AND voided_at IS NULL) AS paid`,
    [id],
  );
  return row!;
}

export async function paySettlement(context: Context, actor: Actor, id: number, amount: number): Promise<Status> {
  const { tx } = context;
  const { to } = await transition(context, {
    action: "settlement.pay",
    actor,
    id,
    decide: async ({ facts }) => {
      const balance = await balanceOf(tx, id);
      const problem = paymentProblem(amount, balance);
      if (problem) throw new CommandError("INVALID", problem);
      const { userId, orgId } = facts.payee!;
      await lockPayee(tx, { userId, orgId });
      const at = now();
      const [payment] = await tx.query(
        `INSERT INTO payments (settlement_id, account_id, amount, paid_on, created_by, created_at)
         SELECT $3, id, $4, $5, $6, $7 FROM payout_accounts WHERE ${OF_PAYEE} AND status = 'ACTIVE' RETURNING id`,
        [userId, orgId, id, amount, kstDate(at), actor.id, at],
      );
      if (!payment) throw new CommandError("BLOCKED", "받는 쪽에 사용 중인 계좌가 없습니다.");
      return statusForBalance({ total: balance.total, paid: balance.paid + amount });
    },
  });
  return to;
}

/** 수령을 확인해 정산을 끝낸다. 주문의 모든 정산이 끝났으면 주문도 종료한다. 이미 잠근 주문만 바꾼다. */
export async function receiveSettlement(context: Context, actor: Actor, id: number): Promise<Status> {
  const { orderId, to } = await transition(context, { action: "settlement.receive", actor, id });
  await finishIfDone(context, orderId);
  return to;
}

export async function disputeSettlement(context: Context, actor: Actor, id: number, reason: string | null): Promise<void> {
  await transition(context, { action: "settlement.dispute", actor, id, reason, set: { disputed_at: now(), disputed_by: actor.id, dispute_reason: reason } });
}

/** 이의를 처리하는 방법은 고른 사유로 정해진다. 조정은 금액, 지급 기록 취소는 지급 번호가 있어야 한다. */
export interface Resolution {
  reason: string | null;
  amount: number | null;
  paymentId: number | null;
}

/** 이의 1건을 조정 항목 추가, 지급 기록 취소, 기각 중 하나로 닫는다. 이미 적은 원장은 고치지 않는다. */
export async function resolveDispute(context: Context, actor: Actor, id: number, { reason, amount, paymentId }: Resolution): Promise<Status> {
  const { tx } = context;
  const { to, orderId } = await transition(context, {
    action: "settlement.resolve",
    actor,
    id,
    reason,
    set: { disputed_at: null, disputed_by: null, dispute_reason: null },
    decide: async ({ facts }) => {
      await lockPayee(tx, facts.payee!);
      if (reason === "AMOUNT_CORRECTED") {
        const problem = adjustmentProblem(amount ?? 0, await balanceOf(tx, id));
        if (problem) throw new CommandError("INVALID", problem);
        // 원장에는 왜 조정했는지 알 수 있도록 이의의 사유를 남긴다.
        await tx.query(
          `INSERT INTO ledger_entries (settlement_id, kind, amount, reason, created_by, created_at)
           SELECT id, 'ADJUSTMENT', $2, dispute_reason, $3, $4 FROM settlements WHERE id = $1`,
          [id, amount, actor.id, now()],
        );
        traceHeadline(`기존 원장 불변 유지 · 조정 항목 ${won(amount!)} INSERT`);
      } else if (reason === "PAYMENT_VOIDED") {
        const [payment] = await tx.query(
          `UPDATE payments p SET voided_at = $3, void_reason = s.dispute_reason FROM settlements s
           WHERE s.id = $1 AND p.settlement_id = s.id AND p.id = $2 AND p.voided_at IS NULL RETURNING p.id`,
          [id, paymentId, now()],
        );
        if (!payment) throw new CommandError("INVALID", "취소할 지급 기록을 골라 주세요.");
      }
      return statusForBalance(await balanceOf(tx, id));
    },
  });
  // 다 지급한 뒤에 계좌가 바뀌었으면 그때는 표시하지 않았다. 다시 지급할 금액이 생겼으므로 여기서 표시한다.
  if (to !== "AWAITING_RECEIPT") {
    const [marked] = await tx.query<{ payer: string }>(
      `UPDATE settlements SET account_changed = true WHERE id = $1 AND NOT account_changed
         AND EXISTS (SELECT 1 FROM payments p JOIN payout_accounts a ON a.id = p.account_id WHERE p.settlement_id = $1 AND a.status = 'OLD')
       RETURNING payer_org_id AS payer`,
      [id],
    );
    if (marked) await noteAccountChanged(context, actor, id, orderId, marked.payer);
  }
  return to;
}
