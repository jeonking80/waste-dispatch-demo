import { won } from "@/domain/format";
import { STATUS_LABELS, statusesOf } from "@/domain/status";
import { History } from "@/features/history";
import { jobTitle } from "@/features/job";
import { causeOf } from "@/features/reports";
import { OrderCard } from "@/features/order-card";
import { disputeOf } from "@/features/settlement-card";
import { pageContext } from "@/server/page";
import { listAccountReviews, listActivity, listApplicants, listDispatches, listOrders, listSettlements } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { CardList, Page, Section } from "@/ui/parts";
import { LINK } from "@/ui/styles";

const ACTIVITY_LIMIT = 15;

export default async function AdminHome() {
  const { actor, db } = await pageContext("admin");
  const orders = await listOrders(db, actor);
  const dispatches = await listDispatches(db, actor);
  const delayed = orders.filter((o) => o.delayed);
  const review = dispatches.filter((d) => d.status === "NEEDS_REVIEW");
  const ready = dispatches.filter((d) => d.status === "VERIFIED").length;
  const settlements = await listSettlements(db, actor);
  const overdue = settlements.filter((s) => s.overdue);
  const disputed = settlements.filter((s) => s.disputedBy);
  const applicants = await listApplicants(db);
  const accounts = await listAccountReviews(db);
  const toSettlements = (
    <PaneLink className={LINK} href="/admin/settlements">
      정산 화면으로
    </PaneLink>
  );
  return (
    <Page title="관제">
      <Counts title="주문" entity="order" rows={orders} />
      <Counts title="배차" entity="dispatch" rows={dispatches} />

      <Section title="확인 필요" count={review.length}>
        <Lines items={review.map((d) => [d.id, `${d.driver} · ${jobTitle(d)} · ${causeOf(d) ?? "위치 또는 증빙 이상"}`])} />
        <PaneLink className={LINK} href="/admin/reviews">
          검수 화면으로
        </PaneLink>
      </Section>
      <Section title="배차 지연" count={delayed.length}>
        <CardList empty="기사를 지정해야 하는 주문이 없습니다.">
          {delayed.map((o) => (
            <OrderCard key={o.orderId} order={o} role="admin" />
          ))}
        </CardList>
      </Section>
      <Section title="확정할 정산" count={ready}>
        {toSettlements}
      </Section>
      <Section title="이의" count={disputed.length}>
        <Lines items={disputed.map((s) => [s.id, `정산 ${s.id}번 · ${disputeOf(s)}`])} />
        {disputed.length > 0 && toSettlements}
      </Section>
      <Section title="연체" count={overdue.length}>
        <Lines items={overdue.map((s) => [s.id, `정산 ${s.id}번 · ${s.payer} · 지급 예정일 ${s.dueOn} · 남은 금액 ${won(s.total - s.paid)}`])} />
        {overdue.length > 0 && toSettlements}
      </Section>
      <Section title="심사 대기" count={applicants.length + accounts.length}>
        <Lines items={[...applicants.map((a) => [a.driverId, `회원 · ${a.driver}`] as const), ...accounts.map((a) => [a.reviewId!, `계좌 변경 · ${a.payee}`] as const)]} />
        <PaneLink className={LINK} href="/admin/members">
          회원 화면으로
        </PaneLink>
      </Section>
      <History title="실시간 활동" entries={await listActivity(db, actor, ACTIVITY_LIMIT)} links />
    </Page>
  );
}

function Lines({ items }: { items: (readonly [key: string | number, text: string])[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-1">
      {items.map(([key, text]) => (
        <li key={key}>{text}</li>
      ))}
    </ul>
  );
}

function Counts({ title, entity, rows }: { title: string; entity: "order" | "dispatch"; rows: { status: string }[] }) {
  return (
    <Section title={title}>
      <dl className="flex flex-wrap gap-x-6 gap-y-3">
        {statusesOf(entity).map((status) => {
          const count = rows.filter((r) => r.status === status).length;
          return (
            <div key={status}>
              <dt className="text-sm text-stone-600">{(STATUS_LABELS[entity] as Record<string, string>)[status]}</dt>
              <dd className={`text-xl tabular-nums ${count ? "font-bold" : "text-stone-500"}`}>{count}</dd>
            </div>
          );
        })}
      </dl>
    </Section>
  );
}
