import { notFound } from "next/navigation";
import { won } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import { jobTitle } from "@/features/job";
import { SettlementActions } from "@/features/settlement-actions";
import { SettlementFlags, disputeOf } from "@/features/settlement-card";
import { allowedActions } from "@/server/commands/transition";
import { pageContext, pageId } from "@/server/page";
import { listLedger, listPayments, listSettlements, type LedgerEntry, type Payment } from "@/server/queries";
import { NextIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Empty, Facts, Notice, Page, Section, StatusBadge } from "@/ui/parts";
import { PrintButton } from "@/ui/print-button";
import { CARD, LINK } from "@/ui/styles";

export default async function Settlement({ params }: { params: Promise<{ id: string }> }) {
  const { account, actor, db } = await pageContext("service");
  const id = await pageId(params);
  const s = (await listSettlements(db, actor, id))[0] ?? notFound();
  const ledger = await listLedger(db, id);
  const payments = await listPayments(db, id);
  const actions = await allowedActions(db, actor, "settlement", id);
  const dispute = disputeOf(s);
  return (
    <Page role={account.role} title={`정산 ${id}번`} printTitle="정산서" aside={<StatusBadge entity="settlement" status={s.status} />}>
      <SettlementFlags settlement={s} />

      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl bg-banner-light text-white @md:grid-cols-3 print:grid-cols-3 print:rounded-none print:border print:border-ink print:bg-ink print:text-ink">
        <Total label="정산 금액" amount={s.total} />
        <Total label="지급한 금액" amount={s.paid} />
        <Total label="남은 금액" amount={s.total - s.paid} strong />
      </dl>

      {dispute && <Notice>이의 처리 중입니다. {dispute}</Notice>}
      {s.accountChanged && account.role === "shipper" && <Notice className="print:hidden">받는 쪽의 계좌가 바뀌었습니다. 지급하기 전에 받을 계좌를 확인해 주세요.</Notice>}
      {account.role === "shipper" && (s.status === "UNPAID" || s.status === "PARTIAL") && !dispute && (
        <Notice tone="info" className="print:hidden">
          지급 예정일({s.dueOn})까지 정산 장부에 유지되며, 송금 후 아래에서 바로 지급을 입력할 수 있습니다.
        </Notice>
      )}

      <div className={`${CARD} @container grid grid-cols-1 items-start gap-x-8 gap-y-6 print:rounded-none print:border-ink print:shadow-none @2xl:grid-cols-2`}>
        <Facts
          items={[
            ["내는 곳", s.payer],
            ["받는 곳", s.payee],
            // 끝난 정산은 지급 기록에 실제로 지급한 계좌가 남아 있다.
            ...(s.status === "COMPLETED" ? [] : ([["받을 계좌", s.account]] as [string, React.ReactNode][])),
            ["지급 예정일", s.dueOn],
            ["운행", `${jobTitle(s)} · ${s.driver}`],
          ]}
        />
        <SettlementActions settlement={s} payments={payments} role={account.role} actions={actions} />
      </div>

      <Section title="정산 내역" count={ledger.length}>
        <Ledger entries={ledger} total={s.total} />
      </Section>
      <Section title="지급 기록" count={payments.length}>
        <Payments payments={payments} />
      </Section>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 print:hidden">
        {account.role === "shipper" && <PrintButton>내역 인쇄</PrintButton>}
        <PaneLink className={LINK} href={`/orders/${s.orderId}`}>
          주문 {s.orderId}번 보기
          <NextIcon className="size-4" />
        </PaneLink>
      </div>
    </Page>
  );
}

const Total = ({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) => (
  <div className="flex items-baseline justify-between gap-3 bg-banner px-5 py-3 @md:block @md:py-5 print:block print:bg-white print:py-3">
    <dt className="text-sm font-medium text-blue-100 print:text-ink-soft">{label}</dt>
    <dd className={`text-2xl font-extrabold tabular-nums ${strong ? "text-amber-300 print:text-ink" : ""}`}>{won(amount)}</dd>
  </div>
);

const TABLE = "overflow-hidden rounded-2xl border border-line bg-white shadow-card print:rounded-none print:border-ink print:shadow-none";
const ROW = "flex justify-between gap-4 px-4 py-3";
const HEAD = `${ROW} border-b border-line bg-slate-50 !py-2 text-sm font-semibold text-ink-soft print:border-ink`;

function Ledger({ entries, total }: { entries: LedgerEntry[]; total: number }) {
  return (
    <div className={TABLE}>
      <p className={HEAD} aria-hidden="true">
        <span>항목</span>
        <span>금액</span>
      </p>
      <ul className="divide-y divide-line">
        {entries.map((l) => (
          <li key={l.id} className={ROW}>
            <span>{l.kind === "FARE" ? "운송료" : `조정 · ${reasonLabel("settlement.dispute", l.reason!)}`}</span>
            <span className="font-semibold tabular-nums">
              {l.amount > 0 && l.kind === "ADJUSTMENT" && "+"}
              {won(l.amount)}
            </span>
          </li>
        ))}
      </ul>
      <p className={`${ROW} border-t-2 border-line font-bold print:border-ink`}>
        <span>합계</span> <span className="tabular-nums">{won(total)}</span>
      </p>
    </div>
  );
}

function Payments({ payments }: { payments: Payment[] }) {
  if (payments.length === 0) return <Empty>아직 지급한 기록이 없습니다.</Empty>;
  return (
    <div className={TABLE}>
      <ul className="divide-y divide-line">
        {payments.map((p) => (
          <li key={p.id} className={`${ROW} items-start`}>
            <div className="min-w-0">
              <p className="font-semibold tabular-nums">{p.paidOn}</p>
              <p className="text-sm text-ink-soft">{p.account}</p>
              {p.voidReason && <p className="text-sm font-semibold text-alert-ink">취소됨 · {reasonLabel("settlement.dispute", p.voidReason)}</p>}
            </div>
            <p className={`shrink-0 text-lg font-bold tabular-nums ${p.voidReason ? "text-ink-soft" : ""}`}>{p.voidReason ? <s>{won(p.amount)}</s> : won(p.amount)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
