import { STATUS_LABELS, statusesOf } from "@/domain/status";
import { nextOpenSlot } from "@/domain/schedule";
import { OrderForm } from "@/features/order-form";
import { OrderTable } from "@/features/order-table";
import { now } from "@/server/clock";
import { pageContext } from "@/server/page";
import { listAllLoadingSites, listOrders, listUnloadingSites } from "@/server/queries";
import { FilterLinks } from "@/ui/filter-links";
import { Page } from "@/ui/parts";

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const { actor, db } = await pageContext("admin");
  const { status: wanted } = await searchParams;
  const status = statusesOf("order").find((s) => s === wanted) ?? null;
  const orders = (await listOrders(db, actor)).filter((o) => !status || o.status === status);
  const labels = STATUS_LABELS.order as Record<string, string>;
  return (
    <Page role="admin" title="주문">
      <details className="@container rounded-2xl border border-line bg-slate-50 p-4 shadow-card">
        <summary className="min-h-11 cursor-pointer content-center font-bold">전화 대행 등록</summary>
        <div className="pt-4">
          <OrderForm role="admin" loading={await listAllLoadingSites(db)} unloading={await listUnloadingSites(db)} first={nextOpenSlot(now())} />
        </div>
      </details>
      <FilterLinks
        label="상태 필터"
        current={status}
        options={[null, ...statusesOf("order")].map((s) => ({ value: s, label: s ? labels[s]! : "전체", href: s ? `/admin/orders?status=${s}` : "/admin/orders" }))}
      />
      <OrderTable orders={orders} empty={status ? "이 상태의 주문이 없습니다." : "등록된 주문이 없습니다."} />
    </Page>
  );
}
