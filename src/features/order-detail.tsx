import type { Actor } from "@/domain/actor";
import { won } from "@/domain/format";
import { allowedActions } from "@/server/commands/transition";
import type { Db } from "@/server/db";
import { listDispatches, listHistory, listOffers, listReports, type OrderSummary } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { PaneLink } from "@/ui/pane";
import { CardList, Facts, Page, Section, StatusBadge } from "@/ui/parts";
import { PRIMARY_BUTTON } from "@/ui/styles";
import { DeclineOffer } from "./driver-home";
import { DispatchActions } from "./dispatch-actions";
import { History } from "./history";
import { JobFacts, jobTitle } from "./job";
import { DispatchItem, OrderActions } from "./order-actions";
import { seatsText } from "./order-card";
import { Reports, causeOf } from "./reports";

export async function ShipperOrder({ db, actor, order }: { db: Db; actor: Actor; order: OrderSummary }) {
  const dispatches = await listDispatches(db, actor, order.orderId);
  const reports = await listReports(db, actor, order.orderId);
  const actions = await Promise.all(dispatches.map((d) => allowedActions(db, actor, "dispatch", d.id)));
  return (
    <Page title={`주문 ${order.orderId}번`} aside={<StatusBadge entity="order" status={order.status} />}>
      <Section title={jobTitle(order)}>
        <JobFacts job={order} extra={[["배차", seatsText(order)]]} />
        <OrderActions order={order} role="shipper" actions={await allowedActions(db, actor, "order", order.orderId)} />
      </Section>
      <Section title="배차 현황" count={dispatches.length}>
        <CardList empty="아직 수락한 기사가 없습니다.">
          {dispatches.map((d, i) => (
            <DispatchItem key={d.id} dispatch={d} reports={reports} role="shipper" actions={actions[i]!} />
          ))}
        </CardList>
      </Section>
      <History entries={await listHistory(db, actor, order.orderId)} />
    </Page>
  );
}

/** 기사는 자기 제안과 배차만 본다. 같은 주문을 다시 제안받을 수 있으므로 마지막 제안을 기준으로 보여 준다. */
export async function DriverOrder({ db, actor, order }: { db: Db; actor: Actor; order: OrderSummary }) {
  const offer = (await listOffers(db, actor.id!, order.orderId)).at(-1)!;
  const dispatch = (await listDispatches(db, actor, order.orderId)).find((d) => d.offerId === offer.id);
  const reports = (await listReports(db, actor, order.orderId)).filter((r) => r.dispatchId === dispatch?.id);
  const cause = dispatch && causeOf(dispatch);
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
        {cause && <p className="rounded-md bg-amber-100 p-3 text-amber-950">{cause}</p>}
        <Reports reports={reports} />
      </Section>
      {actions.includes("offer.accept") && (
        <CommandButton role="driver" action="offer.accept" input={{ id: offer.id }}>
          수락
        </CommandButton>
      )}
      {actions.includes("offer.decline") && <DeclineOffer id={offer.id} />}
      {actions.includes("dispatch.start") && (
        <CommandButton role="driver" action="dispatch.start" input={{ id: dispatch!.id }}>
          운행 시작
        </CommandButton>
      )}
      {actions.includes("dispatch.report") && (
        <PaneLink className={`${PRIMARY_BUTTON} flex items-center justify-center sm:inline-flex`} href={`/orders/${order.orderId}/report`}>
          {dispatch!.status === "REWORK" ? "다시 보고" : "완료 보고"}
        </PaneLink>
      )}
      {dispatch && <DispatchActions id={dispatch.id} role="driver" actions={actions} />}
      {dispatch && dispatch.payee !== dispatch.driver && <Facts items={[["운송료 수령", `${dispatch.payee} (${won(dispatch.fare)})`]]} />}
      <History entries={await listHistory(db, actor, order.orderId)} />
    </Page>
  );
}
