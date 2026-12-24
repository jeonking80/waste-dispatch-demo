import { notFound } from "next/navigation";
import { won } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import { jobTitle } from "@/features/job";
import { SettlementActions } from "@/features/settlement-actions";
import { SettlementFlags, disputeOf } from "@/features/settlement-card";
import { allowedActions } from "@/server/commands/transition";
import { pageContext, pageId } from "@/server/page";
import { listLedger, listPayments, listSettlements } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, CardList, Facts, Page, Section, StatusBadge } from "@/ui/parts";
import { PrintButton } from "@/ui/print-button";
import { LINK } from "@/ui/styles";

export default async function Settlement({ params }: { params: Promise<{ id: string }> }) {
  const { account, actor, db } = await pageContext("service");
  const id = await pageId(params);
  const s = (await listSettlements(db, actor, id))[0] ?? notFound();
  const ledger = await listLedger(db, id);
  const payments = await listPayments(db, id);
  const actions = await allowedActions(db, actor, "settlement", id);
  const dispute = disputeOf(s);
  return (
    <Page title={`정산 ${id}번`} aside={<StatusBadge entity="settlement" status={s.status} />}>
      <div className="space-y-3">
        <SettlementFlags settlement={s} />
        <Facts
          items={[
            ["정산 금액", won(s.total)],
            ["지급한 금액", won(s.paid)],
            ["남은 금액", won(s.total - s.paid)],
            ["지급 예정일", s.dueOn],
            ["내는 곳", s.payer],
            ["받는 곳", s.payee],
            // 끝난 정산은 지급 기록에 실제로 지급한 계좌가 남아 있다.
            ...(s.status === "COMPLETED" ? [] : ([["받을 계좌", s.account]] as [string, React.ReactNode][])),
            ["운행", `${jobTitle(s)} · ${s.driver}`],
          ]}
        />
        {dispute && <p className="rounded-md bg-amber-100 p-3 text-amber-950">이의 처리 중입니다. {dispute}</p>}
        {s.accountChanged && account.role === "shipper" && (
          <p className="rounded-md bg-amber-100 p-3 text-amber-950 print:hidden">받는 쪽의 계좌가 바뀌었습니다. 지급하기 전에 받을 계좌를 확인해 주세요.</p>
        )}
      </div>
      <SettlementActions settlement={s} payments={payments} role={account.role} actions={actions} />
      <Section title="정산 내역" count={ledger.length}>
        <ul>
          {ledger.map((l) => (
            <li key={l.id} className="flex justify-between gap-4 border-b border-stone-200 py-2">
              <span>{l.kind === "FARE" ? "운송료" : `조정 · ${reasonLabel("settlement.dispute", l.reason!)}`}</span>
              <span className="tabular-nums">
                {l.amount > 0 && l.kind === "ADJUSTMENT" && "+"}
                {won(l.amount)}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="지급 기록" count={payments.length}>
        <CardList empty="아직 지급한 기록이 없습니다.">
          {payments.map((p) => (
            <Card key={p.id}>
              <Facts
                items={[
                  ["금액", p.voidReason ? <s key="amount">{won(p.amount)}</s> : won(p.amount)],
                  ["지급일", p.paidOn],
                  ["계좌", p.account],
                  ...(p.voidReason ? ([["취소됨", reasonLabel("settlement.dispute", p.voidReason)]] as [string, React.ReactNode][]) : []),
                ]}
              />
            </Card>
          ))}
        </CardList>
      </Section>
      <div className="flex flex-wrap items-center gap-4 print:hidden">
        {account.role === "shipper" && <PrintButton>내역 인쇄</PrintButton>}
        <PaneLink className={LINK} href={`/orders/${s.orderId}`}>
          주문 {s.orderId}번 보기
        </PaneLink>
      </div>
    </Page>
  );
}
