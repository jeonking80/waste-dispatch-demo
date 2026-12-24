import { won } from "@/domain/format";
import { STATUS_LABELS, statusesOf } from "@/domain/status";
import { History } from "@/features/history";
import { jobTitle } from "@/features/job";
import { OrderCard } from "@/features/order-card";
import { causeOf } from "@/features/reports";
import { disputeOf } from "@/features/settlement-card";
import { pageContext } from "@/server/page";
import { listAccountReviews, listActivity, listApplicants, listDispatches, listOrders, listSettlements } from "@/server/queries";
import { NextIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Kpi, Page, Section } from "@/ui/parts";
import { CARD, LINK } from "@/ui/styles";

const ACTIVITY_LIMIT = 15;

export default async function AdminHome() {
  const { actor, db } = await pageContext("admin");
  const orders = await listOrders(db, actor);
  const dispatches = await listDispatches(db, actor);
  const open = orders.filter((o) => o.status === "OPEN");
  const delayed = orders.filter((o) => o.delayed);
  const review = dispatches.filter((d) => d.status === "NEEDS_REVIEW");
  const ready = dispatches.filter((d) => d.status === "VERIFIED").length;
  const settlements = await listSettlements(db, actor);
  const overdue = settlements.filter((s) => s.overdue);
  const disputed = settlements.filter((s) => s.disputedBy);
  const applicants = await listApplicants(db);
  const accounts = await listAccountReviews(db);
  return (
    <Page role="admin" title="관제">
      <dl className="grid grid-cols-2 gap-3 @3xl:grid-cols-5 @3xl:gap-4">
        <Kpi bar="bg-brand" className="col-span-2 @3xl:col-span-1" label="모집 중" value={`${open.length}건`} note={`빈자리 ${open.reduce((sum, o) => sum + o.remaining, 0)}대`} />
        <Kpi bar="bg-alert" label="배차 지연" value={`${delayed.length}건`} note="기사 지정 필요" />
        <Kpi bar="bg-amber-500" label="확인 필요" value={`${review.length}건`} note="보고 검수 대기" />
        <Kpi bar="bg-rose-600" label="연체·이의" value={`${settlements.filter((s) => s.overdue || s.disputedBy).length}건`} note={`연체 ${overdue.length} · 이의 ${disputed.length}`} />
        <Kpi bar="bg-indigo-600" label="심사 대기" value={`${applicants.length + accounts.length}건`} note={`회원 ${applicants.length} · 계좌 ${accounts.length}`} />
      </dl>

      <div className="grid grid-cols-1 items-start gap-6 @4xl:grid-cols-[1.35fr_1fr]">
        <div className={`${CARD} min-w-0 !p-0`}>
          <h2 className="border-b border-line px-5 py-4 text-lg font-extrabold">긴급 조치 큐</h2>
          <div className="divide-y divide-line [&>section]:px-5 [&>section]:py-4">
            <Section title="확인 필요" count={review.length}>
              <Lines items={review.map((d) => [d.id, `${d.driver} · ${jobTitle(d)} · ${causeOf(d) ?? "위치 또는 증빙 이상"}`])} />
              {review.length > 0 && <Go href="/admin/reviews">검수 화면으로</Go>}
            </Section>
            <Section title="배차 지연" count={delayed.length}>
              {delayed.length > 0 && (
                <ul className="grid grid-cols-1 gap-3">
                  {delayed.map((o) => (
                    <OrderCard key={o.orderId} order={o} role="admin" />
                  ))}
                </ul>
              )}
            </Section>
            <Section title="이의" count={disputed.length}>
              <Lines items={disputed.map((s) => [s.id, `정산 ${s.id}번 · ${disputeOf(s)}`])} />
              {disputed.length > 0 && <Go href="/admin/settlements">정산 화면으로</Go>}
            </Section>
            <Section title="연체" count={overdue.length}>
              <Lines items={overdue.map((s) => [s.id, `정산 ${s.id}번 · ${s.payer} · 지급 예정일 ${s.dueOn} · 남은 금액 ${won(s.total - s.paid)}`])} />
              {overdue.length > 0 && <Go href="/admin/settlements">정산 화면으로</Go>}
            </Section>
            <Section title="심사 대기" count={applicants.length + accounts.length}>
              <Lines
                items={[...applicants.map((a) => [a.driverId, `회원 · ${a.driver}`] as const), ...accounts.map((a) => [a.reviewId!, `계좌 변경 · ${a.payee}`] as const)]}
              />
              {applicants.length + accounts.length > 0 && <Go href="/admin/members">회원 화면으로</Go>}
            </Section>
            <Section title="확정할 정산" count={ready}>
              {ready > 0 && <Go href="/admin/settlements">정산 화면으로</Go>}
            </Section>
          </div>
        </div>
        <div className="min-w-0 space-y-6">
          <Counts title="주문" entity="order" rows={orders} />
          <Counts title="배차" entity="dispatch" rows={dispatches} />
        </div>
      </div>
      <History title="실시간 활동" entries={await listActivity(db, actor, ACTIVITY_LIMIT)} links />
    </Page>
  );
}

const Go = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <PaneLink className={LINK} href={href}>
    {children}
    <NextIcon className="size-4" />
  </PaneLink>
);

function Lines({ items }: { items: (readonly [key: string | number, text: string])[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-1.5">
      {items.map(([key, text]) => (
        <li key={key} className="rounded-lg bg-slate-50 px-3 py-2 font-medium">
          {text}
        </li>
      ))}
    </ul>
  );
}

/** 상태마다 몇 건인지. 막대는 전체에서 차지하는 비율이다. */
function Counts({ title, entity, rows }: { title: string; entity: "order" | "dispatch"; rows: { status: string }[] }) {
  return (
    <Section title={title} count={rows.length} panel>
      <dl className="space-y-2">
        {statusesOf(entity).map((status) => {
          const count = rows.filter((r) => r.status === status).length;
          return (
            <div key={status} className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-3">
              <dt className="text-sm text-ink-soft">{(STATUS_LABELS[entity] as Record<string, string>)[status]}</dt>
              <dd className="col-start-3 row-start-1 text-right font-bold tabular-nums">{count}</dd>
              <dd className="col-start-2 row-start-1 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${rows.length ? (count / rows.length) * 100 : 0}%` }} />
              </dd>
            </div>
          );
        })}
      </dl>
    </Section>
  );
}
