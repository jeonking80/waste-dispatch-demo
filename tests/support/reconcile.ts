import { expect } from "vitest";
import type { Db } from "@/server/db/types";

/** 금액 대조. 설계안 2-11의 누락·중복·금액 일치 3항목과, 상태가 잔액에 맞는지 본다. 어긋난 것이 있으면 그대로 보여 준다. */
export async function reconcile(db: Db, at = ""): Promise<void> {
  const wrong = async (name: string, sql: string) => expect(await db.query(sql), `${at} ${name}`).toEqual([]);
  await wrong(
    "정산 등록된 배차마다 정산이 1건 있고, 나머지에는 없다",
    "SELECT d.id, d.status, count(s.id) FROM dispatches d LEFT JOIN settlements s ON s.dispatch_id = d.id GROUP BY d.id HAVING count(s.id) <> (d.status = 'SETTLED')::int",
  );
  await wrong(
    "종료된 주문의 배차는 취소됐거나 정산이 끝났다",
    "SELECT o.id, d.id AS dispatch, d.status, s.status AS settlement FROM orders o JOIN dispatches d ON d.order_id = o.id LEFT JOIN settlements s ON s.dispatch_id = d.id WHERE o.status = 'DONE' AND d.status <> 'CANCELLED' AND s.status IS DISTINCT FROM 'COMPLETED'",
  );
  const amounts = `SELECT s.id, s.status, d.fare, coalesce(l.total, 0) AS total, coalesce(l.fares, 0) AS fares, coalesce(l.adjusted, 0) AS adjusted, coalesce(p.paid, 0) AS paid,
      s.account_changed, s.payee_user_id, s.payee_org_id
    FROM settlements s JOIN dispatches d ON d.id = s.dispatch_id
    LEFT JOIN (SELECT settlement_id, sum(amount) AS total, sum(amount) FILTER (WHERE kind = 'FARE') AS fares, sum(amount) FILTER (WHERE kind = 'ADJUSTMENT') AS adjusted
               FROM ledger_entries GROUP BY 1) l ON l.settlement_id = s.id
    LEFT JOIN (SELECT settlement_id, sum(amount) AS paid FROM payments WHERE voided_at IS NULL GROUP BY 1) p ON p.settlement_id = s.id`;
  await wrong("정산 금액은 등록 당시 운송료와 조정 금액의 합이다", `SELECT * FROM (${amounts}) x WHERE fares <> fare OR total <> fare + adjusted`);
  await wrong("정산 완료 건은 지급 합계가 정산 금액과 같다", `SELECT * FROM (${amounts}) x WHERE status = 'COMPLETED' AND paid <> total`);
  await wrong(
    "상태는 잔액과 맞는다",
    `SELECT * FROM (${amounts}) x WHERE paid > total OR (status <> 'COMPLETED' AND status <> CASE WHEN paid = total THEN 'AWAITING_RECEIPT' WHEN paid > 0 THEN 'PARTIAL' ELSE 'UNPAID' END)`,
  );
  await wrong(
    "조정 항목과 취소한 지급은 이의를 처리한 횟수와 같다",
    `SELECT * FROM (SELECT (SELECT count(*) FROM events WHERE action = 'settlement.resolve' AND reason = 'AMOUNT_CORRECTED') - (SELECT count(*) FROM ledger_entries WHERE kind = 'ADJUSTMENT') AS adjustments,
       (SELECT count(*) FROM events WHERE action = 'settlement.resolve' AND reason = 'PAYMENT_VOIDED') - (SELECT count(*) FROM payments WHERE voided_at IS NOT NULL) AS voids) x WHERE adjustments <> 0 OR voids <> 0`,
  );
  await wrong(
    "바뀐 계좌로 지급할 금액이 남았으면 '계좌 변경됨'이 보인다",
    `SELECT * FROM (${amounts}) x WHERE status IN ('UNPAID', 'PARTIAL') AND NOT account_changed
       AND EXISTS (SELECT 1 FROM payments p JOIN payout_accounts a ON a.id = p.account_id WHERE p.settlement_id = x.id AND a.status <> 'ACTIVE')`,
  );
  await wrong("받는 쪽마다 쓰는 계좌는 1개다", "SELECT payee_user_id, payee_org_id FROM payout_accounts GROUP BY 1, 2 HAVING count(*) FILTER (WHERE status = 'ACTIVE') <> 1");
}
