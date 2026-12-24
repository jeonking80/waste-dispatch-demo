import { STATUS_LABELS, statusesOf } from "@/domain/status";
import { History } from "@/features/history";
import { jobTitle } from "@/features/job";
import { causeOf } from "@/features/reports";
import { OrderCard } from "@/features/order-card";
import { pageContext } from "@/server/page";
import { listActivity, listDispatches, listOrders } from "@/server/queries";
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
  return (
    <Page title="관제">
      <Counts title="주문" entity="order" rows={orders} />
      <Counts title="배차" entity="dispatch" rows={dispatches} />

      <Section title="확인 필요" count={review.length}>
        {review.length > 0 && (
          <ul className="space-y-1">
            {review.map((d) => (
              <li key={d.id}>
                {d.driver} · {jobTitle(d)} · {causeOf(d) ?? "위치 또는 증빙 이상"}
              </li>
            ))}
          </ul>
        )}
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
        <PaneLink className={LINK} href="/admin/settlements">
          정산 화면으로
        </PaneLink>
      </Section>
      <History title="실시간 활동" entries={await listActivity(db, actor, ACTIVITY_LIMIT)} links />
    </Page>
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
