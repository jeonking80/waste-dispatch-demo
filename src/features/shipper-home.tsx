import type { Actor } from "@/domain/actor";
import { won } from "@/domain/format";
import type { Db } from "@/server/db";
import { listDispatches, listOrders, listReports, listSettlements } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, CardList, Facts, Page, Section } from "@/ui/parts";
import { LINK, PRIMARY_BUTTON } from "@/ui/styles";
import { DispatchActions } from "./dispatch-actions";
import { jobTitle } from "./job";
import { OrderCard } from "./order-card";
import { Reports } from "./reports";

export async function ShipperHome({ db, actor }: { db: Db; actor: Actor }) {
  const orders = (await listOrders(db, actor)).filter((o) => o.status === "OPEN" || o.status === "CLOSED");
  const reported = (await listDispatches(db, actor)).filter((d) => d.status === "REPORTED");
  const reports = await listReports(db, actor);
  const unpaid = (await listSettlements(db, actor)).filter((s) => s.status === "UNPAID" || s.status === "PARTIAL");

  return (
    <Page
      title="홈"
      aside={
        <PaneLink className={`${PRIMARY_BUTTON} flex items-center justify-center`} href="/orders/new">
          주문 등록
        </PaneLink>
      }
    >
      <Section title="확인할 보고" count={reported.length}>
        <CardList empty="확인할 완료 보고가 없습니다.">
          {reported.map((d) => (
            <Card key={d.id}>
              <Facts items={[["운행", jobTitle(d)], ["기사", `${d.driver} · ${d.vehicle}`], ["상차지", d.loading], ["하차지", d.unloading]]} />
              <Reports reports={reports.filter((r) => r.dispatchId === d.id)} />
              <DispatchActions id={d.id} role="shipper" actions={["dispatch.confirm", "dispatch.flag"]} />
            </Card>
          ))}
        </CardList>
      </Section>

      <Section title="지급할 금액" count={unpaid.length}>
        {unpaid.length > 0 && <p className="text-2xl font-bold">{won(unpaid.reduce((sum, s) => sum + s.total - s.paid, 0))}</p>}
        {unpaid.length > 0 ? (
          <PaneLink className={LINK} href="/settlements">
            정산 목록 보기
          </PaneLink>
        ) : (
          <p className="text-stone-600">지급할 정산이 없습니다.</p>
        )}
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
