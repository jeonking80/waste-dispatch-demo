import type { Role } from "@/domain/actor";
import type { OrderSummary } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, Flag, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { JobFacts, jobTitle } from "./job";
import { orderPath } from "./order-path";

export const seatsText = ({ required, remaining }: OrderSummary) => `${required}대 중 ${required - remaining}대 확정`;

export function OrderCard({ order, role }: { order: OrderSummary; role: Role }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{jobTitle(order)}</h3>
        <span className="flex flex-wrap justify-end gap-2">
          {role === "admin" && order.delayed && <Flag>배차 지연</Flag>}
          <StatusBadge entity="order" status={order.status} />
        </span>
      </div>
      <JobFacts
        job={order}
        extra={[["배차", seatsText(order)], ...(role === "admin" ? ([["배출자", `${order.shipper}${order.source === "PHONE" ? " · 전화 대행" : ""}`]] as [string, string][]) : [])]}
      />
      <PaneLink className={LINK} href={orderPath(role, order.orderId)}>
        주문 {order.orderId}번 보기
      </PaneLink>
    </Card>
  );
}
