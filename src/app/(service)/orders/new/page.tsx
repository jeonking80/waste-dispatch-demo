import { notFound } from "next/navigation";
import { SLOT_IDS, kstDate, nextOpenSlot, slotTimes } from "@/domain/schedule";
import { OrderForm } from "@/features/order-form";
import { now } from "@/server/clock";
import { pageContext } from "@/server/page";
import { listLoadingSites, listUnloadingSites } from "@/server/queries";
import { Page } from "@/ui/parts";

export default async function NewOrder() {
  const { account, db } = await pageContext("service");
  if (account.role !== "shipper") notFound();
  const at = now();
  const today = kstDate(at);
  return (
    <Page title="주문 등록">
      <OrderForm
        loading={await listLoadingSites(db, account.orgId)}
        unloading={await listUnloadingSites(db)}
        today={today}
        started={SLOT_IDS.filter((slot) => slotTimes(today, slot).startsAt <= at)}
        initial={nextOpenSlot(at)}
      />
    </Page>
  );
}
