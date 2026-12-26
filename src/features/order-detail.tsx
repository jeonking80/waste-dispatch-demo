import type { Actor } from "@/domain/actor";
import { won } from "@/domain/format";
import { allowedActions } from "@/server/commands/transition";
import type { Db } from "@/server/db";
import { listDispatches, listHistory, listOffers, listReports, type OrderSummary } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { PaneLink } from "@/ui/pane";
import { CardList, Notice, Page, Section, StatusBadge } from "@/ui/parts";
import { CARD, PRIMARY_BUTTON } from "@/ui/styles";
import { DispatchActions } from "./dispatch-actions";
import { DispatchSteps } from "./dispatch-steps";
import { OfferActions } from "./driver-home";
import { History } from "./history";
import { JobFacts, jobTitle } from "./job";
import { DispatchItem, OrderActions, SettlementLink, settlementText } from "./order-actions";
import { Seats } from "./order-card";
import { Reports, causeOf } from "./reports";

export async function ShipperOrder({ db, actor, order }: { db: Db; actor: Actor; order: OrderSummary }) {
  const dispatches = await listDispatches(db, actor, order.orderId);
  const reports = await listReports(db, actor, order.orderId);
  const actions = await Promise.all(dispatches.map((d) => allowedActions(db, actor, "dispatch", d.id)));
  return (
    <Page role="shipper" title={`주문 ${order.orderId}번`} aside={<StatusBadge entity="order" status={order.status} />}>
      <div className="grid grid-cols-1 items-start gap-6 @4xl:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <Section title="배차 현황" count={dispatches.length}>
            <CardList empty="아직 수락한 기사가 없습니다.">
              {dispatches.map((d, i) => (
                <DispatchItem key={d.id} dispatch={d} reports={reports} role="shipper" actions={actions[i]!} />
              ))}
            </CardList>
          </Section>
          <History entries={await listHistory(db, actor, order.orderId)} />
        </div>
        <div className="-order-1 min-w-0 @4xl:order-none">
          <Section title={jobTitle(order)} panel>
            <JobFacts job={order} />
            <Seats order={order} />
            <OrderActions order={order} role="shipper" actions={await allowedActions(db, actor, "order", order.orderId)} />
          </Section>
        </div>
      </div>
    </Page>
  );
}

/** 기사는 자기 제안과 배차만 본다. 같은 주문을 다시 제안받을 수 있으므로 마지막 제안을 기준으로 보여 준다. */
export async function DriverOrder({ db, actor, order }: { db: Db; actor: Actor; order: OrderSummary }) {
  const offer = (await listOffers(db, actor.id!, order.orderId)).at(-1)!;
  const dispatch = (await listDispatches(db, actor, order.orderId)).find((d) => d.offerId === offer.id);
  const reports = (await listReports(db, actor, order.orderId)).filter((r) => r.dispatchId === dispatch?.id);
  const cause = dispatch && causeOf(dispatch);
  // 관리자가 문제없다고 확인한 것은 주의가 아니라 안내로 보여 준다.
  const cleared = dispatch?.lastAction === "dispatch.approve" || dispatch?.lastAction === "dispatch.confirmFor";
  const actions = dispatch
    ? await allowedActions(db, actor, "dispatch", dispatch.id)
    : await allowedActions(db, actor, "offer", offer.id);
  // 소속 업체가 받는 정산은 기사가 열 수 없으므로 본인이 받을 때만 보여 준다.
  const settlement = dispatch && dispatch.payee === dispatch.driver ? settlementText(dispatch) : null;
  const facts: [string, React.ReactNode][] = [
    ["배출자", order.shipper],
    ...(dispatch ? ([["차량", dispatch.vehicle]] as [string, string][]) : []),
    ...(dispatch && dispatch.payee !== dispatch.driver ? ([["운송료 수령", `${dispatch.payee} (${won(dispatch.fare)})`]] as [string, string][]) : []),
    ...(settlement ? ([["정산", settlement]] as [string, string][]) : []),
  ];
  return (
    <Page
      role="driver"
      title={jobTitle(order)}
      aside={dispatch ? <StatusBadge entity="dispatch" status={dispatch.status} /> : <StatusBadge entity="offer" status={offer.status} />}
    >
      {dispatch && dispatch.status !== "CANCELLED" && (
        <div className={CARD}>
          <DispatchSteps status={dispatch.status} />
        </div>
      )}
      {cause && <Notice tone={cleared ? "info" : "attention"}>{cause}</Notice>}
      <Section title="작업 내용" panel>
        <JobFacts job={order} extra={facts} />
        <Reports reports={reports} />
        {settlement && <SettlementLink id={dispatch!.settlementId!} />}
      </Section>
      {!dispatch && actions.length > 0 && <OfferActions id={offer.id} accept={actions.includes("offer.accept")} decline={actions.includes("offer.decline")} />}
      {actions.includes("dispatch.start") && (
        <CommandButton role="driver" action="dispatch.start" input={{ id: dispatch!.id }}>
          운행 시작
        </CommandButton>
      )}
      {actions.includes("dispatch.report") && (
        <PaneLink className={PRIMARY_BUTTON} href={`/orders/${order.orderId}/report`}>
          {dispatch!.status === "REWORK" ? "다시 보고" : "완료 보고"}
        </PaneLink>
      )}
      {dispatch && <DispatchActions id={dispatch.id} role="driver" actions={actions} />}
      <History entries={await listHistory(db, actor, order.orderId)} />
    </Page>
  );
}
