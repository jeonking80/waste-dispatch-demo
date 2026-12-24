import type { OrderSummary } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { JobFacts, jobTitle } from "./job";

export function OrderCard({ order }: { order: OrderSummary }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{jobTitle(order)}</h3>
        <StatusBadge entity="order" status={order.status} />
      </div>
      <JobFacts job={order} extra={[["배차", `${order.required}대 중 ${order.required - order.remaining}대 확정`]]} />
      <PaneLink className={LINK} href={`/orders/${order.orderId}`}>
        주문 {order.orderId}번 보기
      </PaneLink>
    </Card>
  );
}
