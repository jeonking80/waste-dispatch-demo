import { STATUS_LABELS, statusesOf } from "@/domain/status";
import { nextOpenSlot } from "@/domain/schedule";
import { OrderCard } from "@/features/order-card";
import { OrderForm } from "@/features/order-form";
import { now } from "@/server/clock";
import { pageContext } from "@/server/page";
import { listAllLoadingSites, listOrders, listUnloadingSites } from "@/server/queries";
import { FilterLinks } from "@/ui/filter-links";
import { CardList, Page } from "@/ui/parts";

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const { actor, db } = await pageContext("admin");
  const { status: wanted } = await searchParams;
  const status = statusesOf("order").find((s) => s === wanted) ?? null;
  const orders = (await listOrders(db, actor)).filter((o) => !status || o.status === status);
  const labels = STATUS_LABELS.order as Record<string, string>;
  return (
    <Page title="주문">
      <details className="rounded-md border border-stone-300 bg-white p-4">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">전화 대행 등록</summary>
        <div className="pt-4">
          <OrderForm role="admin" loading={await listAllLoadingSites(db)} unloading={await listUnloadingSites(db)} first={nextOpenSlot(now())} />
        </div>
      </details>
      <FilterLinks
        label="상태 필터"
        current={status}
        options={[null, ...statusesOf("order")].map((s) => ({ value: s, label: s ? labels[s]! : "전체", href: s ? `/admin/orders?status=${s}` : "/admin/orders" }))}
      />
      <CardList empty={status ? "이 상태의 주문이 없습니다." : "등록된 주문이 없습니다."}>
        {orders.map((o) => (
          <OrderCard key={o.orderId} order={o} role="admin" />
        ))}
      </CardList>
    </Page>
  );
}
