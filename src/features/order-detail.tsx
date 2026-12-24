import type { Actor } from "@/domain/actor";
import { won } from "@/domain/format";
import { allowedActions } from "@/server/commands/transition";
import type { Db } from "@/server/db";
import { listDispatches, listHistory, listOffers, type OrderSummary } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { PaneLink } from "@/ui/pane";
import { Card, CardList, Facts, Page, Section, StatusBadge } from "@/ui/parts";
import { PRIMARY_BUTTON } from "@/ui/styles";
import { History } from "./history";
import { JobFacts, jobTitle } from "./job";

export async function ShipperOrder({ db, actor, order }: { db: Db; actor: Actor; order: OrderSummary }) {
  const dispatches = await listDispatches(db, actor, order.orderId);
  const actions = await Promise.all(dispatches.map((d) => allowedActions(db, actor, "dispatch", d.id)));
  return (
    <Page title={`주문 ${order.orderId}번`} aside={<StatusBadge entity="order" status={order.status} />}>
      <Section title={jobTitle(order)}>
        <JobFacts job={order} extra={[["배차", `${order.required}대 중 ${order.required - order.remaining}대 확정`]]} />
      </Section>
      <Section title="배차 현황" count={dispatches.length}>
        <CardList empty="아직 수락한 기사가 없습니다.">
          {dispatches.map((d, i) => (
            <Card key={d.id}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold">
                  {d.driver} · {d.vehicle}
                </h3>
                <StatusBadge entity="dispatch" status={d.status} />
              </div>
              {actions[i]!.includes("dispatch.confirm") && (
                <CommandButton role="shipper" action="dispatch.confirm" input={{ id: d.id }}>
                  완료 확인
                </CommandButton>
              )}
            </Card>
          ))}
        </CardList>
      </Section>
      <History entries={await listHistory(db, actor, order.orderId)} />
    </Page>
  );
}

/** 기사는 자기 제안과 배차만 본다. 같은 주문을 다시 맡을 수 있으므로 마지막 것을 보여 준다. */
export async function DriverOrder({ db, actor, order }: { db: Db; actor: Actor; order: OrderSummary }) {
  const dispatch = (await listDispatches(db, actor, order.orderId)).at(-1);
  const offer = (await listOffers(db, actor.id!, order.orderId)).at(-1)!;
  const actions = dispatch
    ? await allowedActions(db, actor, "dispatch", dispatch.id)
    : await allowedActions(db, actor, "offer", offer.id);
  return (
    <Page
      title={jobTitle(order)}
      aside={dispatch ? <StatusBadge entity="dispatch" status={dispatch.status} /> : <StatusBadge entity="offer" status={offer.status} />}
    >
      <Section title="작업 내용">
        <JobFacts job={order} extra={[["배출자", order.shipper], ...(dispatch ? ([["차량", dispatch.vehicle]] as [string, string][]) : [])]} />
      </Section>
      {actions.includes("offer.accept") && (
        <CommandButton role="driver" action="offer.accept" input={{ id: offer.id }}>
          수락
        </CommandButton>
      )}
      {actions.includes("dispatch.start") && (
        <CommandButton role="driver" action="dispatch.start" input={{ id: dispatch!.id }}>
          운행 시작
        </CommandButton>
      )}
      {actions.includes("dispatch.report") && (
        <PaneLink className={`${PRIMARY_BUTTON} flex items-center justify-center sm:inline-flex`} href={`/orders/${order.orderId}/report`}>
          완료 보고
        </PaneLink>
      )}
      {dispatch && dispatch.payee !== dispatch.driver && <Facts items={[["운송료 수령", `${dispatch.payee} (${won(dispatch.fare)})`]]} />}
      <History entries={await listHistory(db, actor, order.orderId)} />
    </Page>
  );
}
