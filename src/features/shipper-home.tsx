import type { Actor } from "@/domain/actor";
import { won } from "@/domain/format";
import type { Db } from "@/server/db";
import { listDispatches, listOrders, listReports, listSettlements } from "@/server/queries";
import { NextIcon, PlusIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Card, CardHead, CardList, Kpi, Page, Section } from "@/ui/parts";
import { PRIMARY_BUTTON } from "@/ui/styles";
import { DispatchActions } from "./dispatch-actions";
import { Route, When } from "./job";
import { OrderCard } from "./order-card";
import { Reports } from "./reports";

/** 배출자 화면 오른쪽 위의 버튼 */
export const NewOrderButton = () => (
  <PaneLink className={PRIMARY_BUTTON} href="/orders/new">
    <PlusIcon />
    주문 등록
  </PaneLink>
);

export async function ShipperHome({ db, actor }: { db: Db; actor: Actor }) {
  const orders = (await listOrders(db, actor)).filter((o) => o.status === "OPEN" || o.status === "CLOSED");
  const reported = (await listDispatches(db, actor)).filter((d) => d.status === "REPORTED");
  const reports = await listReports(db, actor);
  const unpaid = (await listSettlements(db, actor)).filter((s) => s.status === "UNPAID" || s.status === "PARTIAL");
  const seats = orders.filter((o) => o.status === "OPEN").reduce((sum, o) => sum + o.remaining, 0);

  return (
    <Page role="shipper" title="홈" aside={<NewOrderButton />}>
      <dl className="grid grid-cols-2 gap-3 @2xl:grid-cols-3">
        <Kpi label="진행 중 주문" value={`${orders.length}건`} note={seats ? `기사를 찾는 자리 ${seats}대` : "기사를 찾는 자리 없음"} />
        <Kpi label="확인할 보고" value={`${reported.length}건`} note={reported.length ? "완료를 확인해 주세요" : "모두 확인함"} />
        <Kpi
          className="col-span-2 @2xl:col-span-1"
          label="지급할 금액"
          value={won(unpaid.reduce((sum, s) => sum + s.total - s.paid, 0))}
          note={
            <PaneLink className="font-semibold text-brand hover:underline" href="/settlements">
              정산 목록 보기 <NextIcon className="inline size-3.5" />
            </PaneLink>
          }
        />
      </dl>

      <Section title="확인할 보고" count={reported.length}>
        <CardList empty="확인할 완료 보고가 없습니다.">
          {reported.map((d) => (
            <Card key={d.id}>
              <CardHead title={<Route job={d} />} />
              <When job={d} />
              <p className="font-medium">
                {d.driver} · {d.vehicle}
              </p>
              <Reports reports={reports.filter((r) => r.dispatchId === d.id)} />
              <DispatchActions id={d.id} role="shipper" actions={["dispatch.confirm", "dispatch.flag"]} />
            </Card>
          ))}
        </CardList>
      </Section>

      <Section title="진행 중 주문" count={orders.length}>
        <CardList empty="진행 중인 주문이 없습니다. 주문을 등록하면 조건에 맞는 기사에게 제안을 보냅니다.">
          {orders.map((o) => (
            <OrderCard key={o.orderId} order={o} role="shipper" />
          ))}
        </CardList>
      </Section>
    </Page>
  );
}
