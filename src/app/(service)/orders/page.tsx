import { DispatchCard } from "@/features/dispatch-card";
import { OrderCard } from "@/features/order-card";
import { pageContext } from "@/server/page";
import { listDispatches, listOrders } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { CardList, Page } from "@/ui/parts";
import { PRIMARY_BUTTON } from "@/ui/styles";

export default async function Orders() {
  const { account, actor, db } = await pageContext("service");
  if (account.role === "driver") {
    const dispatches = (await listDispatches(db, actor)).reverse();
    return (
      <Page title="내 배차">
        <CardList empty="아직 맡은 배차가 없습니다.">
          {dispatches.map((d) => (
            <DispatchCard key={d.id} dispatch={d} />
          ))}
        </CardList>
      </Page>
    );
  }
  return (
    <Page
      title="내 주문"
      aside={
        <PaneLink className={`${PRIMARY_BUTTON} flex items-center justify-center`} href="/orders/new">
          주문 등록
        </PaneLink>
      }
    >
      <CardList empty="등록한 주문이 없습니다.">
        {(await listOrders(db, actor)).map((o) => (
          <OrderCard key={o.orderId} order={o} role="shipper" />
        ))}
      </CardList>
    </Page>
  );
}
