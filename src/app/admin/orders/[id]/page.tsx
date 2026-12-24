import { notFound } from "next/navigation";
import { vacancyProblem } from "@/domain/transitions";
import { reasonLabel } from "@/domain/reasons";
import { History } from "@/features/history";
import { JobFacts, jobTitle } from "@/features/job";
import { NominateForm } from "@/features/nominate-form";
import { DispatchItem, OrderActions } from "@/features/order-actions";
import { Seats } from "@/features/order-card";
import { now } from "@/server/clock";
import { allowedActions } from "@/server/commands/transition";
import { listNominees } from "@/server/matching";
import { pageContext, pageId } from "@/server/page";
import { findOrder, listDispatches, listHistory, listOrderOffers, listReports } from "@/server/queries";
import { CardList, Flag, Page, Section, StatusBadge } from "@/ui/parts";

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  const { actor, db } = await pageContext("admin");
  const id = await pageId(params);
  const order = (await findOrder(db, actor, id)) ?? notFound();
  const dispatches = await listDispatches(db, actor, id);
  const actions = await Promise.all(dispatches.map((d) => allowedActions(db, actor, "dispatch", d.id)));
  const reports = await listReports(db, actor, id);
  const offers = await listOrderOffers(db, id);
  const vacant = !vacancyProblem({ now: now(), startsAt: order.startsAt, orderStatus: order.status, remaining: order.remaining });
  return (
    <Page
      role="admin"
      title={`주문 ${id}번`}
      aside={
        <span className="flex gap-2">
          {order.delayed && <Flag>배차 지연</Flag>}
          <StatusBadge entity="order" status={order.status} />
        </span>
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 @4xl:grid-cols-[1.35fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Section title={jobTitle(order)} panel>
            <JobFacts
              job={order}
              extra={[
                ["배출자", order.shipper],
                ["등록", order.source === "PHONE" ? "전화 대행" : "배출자 직접"],
              ]}
            />
            <Seats order={order} />
            <OrderActions order={order} role="admin" actions={await allowedActions(db, actor, "order", id)} />
          </Section>

          <Section title="배차 현황" count={dispatches.length}>
            <CardList empty="아직 수락한 기사가 없습니다.">
              {dispatches.map((d, i) => (
                <DispatchItem key={d.id} dispatch={d} reports={reports} role="admin" actions={actions[i]!} />
              ))}
            </CardList>
          </Section>

          {vacant && (
            <Section title="기사 지정" panel>
              <NominateForm orderId={id} nominees={await listNominees(db, id)} />
            </Section>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <Section title="보낸 제안" count={offers.length} panel>
            {offers.length === 0 && <p className="text-ink-soft">조건에 맞는 기사가 없어 보낸 제안이 없습니다.</p>}
            <ul className="divide-y divide-line">
              {offers.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    {o.driver} · {o.round}차{o.reason && ` · ${reasonLabel("offer.decline", o.reason)}`}
                  </span>
                  <StatusBadge entity="offer" status={o.status} />
                </li>
              ))}
            </ul>
          </Section>
          <History entries={await listHistory(db, actor, id)} />
        </div>
      </div>
    </Page>
  );
}
