import { DispatchDays } from "@/features/dispatch-card";
import { OrderCard } from "@/features/order-card";
import { NewOrderButton } from "@/features/shipper-home";
import { pageContext } from "@/server/page";
import { listDispatches, listOrders } from "@/server/queries";
import { CardList, Empty, Page } from "@/ui/parts";

export default async function Orders() {
  const { account, actor, db } = await pageContext("service");
  if (account.role === "driver") {
    const dispatches = (await listDispatches(db, actor)).reverse();
    return (
      <Page role="driver" title="내 배차">
        {dispatches.length === 0 ? (
          <Empty>아직 맡은 배차가 없습니다.</Empty>
        ) : (
          <ul className="space-y-3">
            <DispatchDays dispatches={dispatches} />
          </ul>
        )}
      </Page>
    );
  }
  return (
    <Page role="shipper" title="내 주문" aside={<NewOrderButton />}>
      <CardList empty="등록한 주문이 없습니다.">
        {(await listOrders(db, actor)).map((o) => (
          <OrderCard key={o.orderId} order={o} role="shipper" />
        ))}
      </CardList>
    </Page>
  );
}
