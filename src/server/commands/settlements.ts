import type { Actor } from "@/domain/actor";
import { paymentProblem, statusForBalance, type Balance } from "@/domain/money";
import { kstDate } from "@/domain/schedule";
import type { Status } from "@/domain/status";
import { now } from "../clock";
import type { Queryable } from "../db/types";
import { CommandError } from "./error";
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
    decide: async () => {
      const balance = await balanceOf(tx, id);
      const problem = paymentProblem(amount, balance);
      if (problem) throw new CommandError("INVALID", problem);
      const at = now();
      const [payment] = await tx.query(
        `INSERT INTO payments (settlement_id, account_id, amount, paid_on, created_by, created_at)
         SELECT s.id, a.id, $2, $3, $4, $5 FROM settlements s JOIN payout_accounts a ON a.status = 'ACTIVE'
           AND a.payee_user_id IS NOT DISTINCT FROM s.payee_user_id AND a.payee_org_id IS NOT DISTINCT FROM s.payee_org_id
         WHERE s.id = $1 RETURNING id`,
        [id, amount, kstDate(at), actor.id, at],
      );
      if (!payment) throw new CommandError("BLOCKED", "받는 쪽에 사용 중인 계좌가 없습니다.");
      return statusForBalance({ total: balance.total, paid: balance.paid + amount });
    },
  });
  return to;
}
