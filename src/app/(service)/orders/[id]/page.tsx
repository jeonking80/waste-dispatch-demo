import { notFound } from "next/navigation";
import { DriverOrder, ShipperOrder } from "@/features/order-detail";
import { pageContext, pageId } from "@/server/page";
import { findOrder } from "@/server/queries";

export default async function Order({ params }: { params: Promise<{ id: string }> }) {
  const { account, actor, db } = await pageContext("service");
  // 볼 수 없는 주문은 있는지조차 알리지 않는다.
  const order = (await findOrder(db, actor, await pageId(params))) ?? notFound();
  const View = account.role === "shipper" ? ShipperOrder : DriverOrder;
  return <View db={db} actor={actor} order={order} />;
}
