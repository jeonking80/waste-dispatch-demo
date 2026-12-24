import { notFound } from "next/navigation";
import { nextOpenSlot } from "@/domain/schedule";
import { OrderForm } from "@/features/order-form";
import { now } from "@/server/clock";
import { pageContext } from "@/server/page";
import { listLoadingSites, listUnloadingSites } from "@/server/queries";
import { Page } from "@/ui/parts";

export default async function NewOrder() {
  const { account, db } = await pageContext("service");
  if (account.role !== "shipper") notFound();
  return (
    <Page role="shipper" title="주문 등록">
      <OrderForm
        role="shipper"
        loading={await listLoadingSites(db, account.orgId)}
        unloading={await listUnloadingSites(db)}
        first={nextOpenSlot(now())}
      />
    </Page>
  );
}
