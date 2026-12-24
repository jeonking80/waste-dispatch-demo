import type { Role } from "@/domain/actor";
import type { OrderSummary } from "@/server/queries";
import { NextIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Card, CardHead, Flag, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { Fare, JobChips, Route, When } from "./job";
import { orderPath } from "./order-path";

export const seatsText = ({ required, remaining }: OrderSummary) => `${required}대 중 ${required - remaining}대 확정`;

/** 배차가 얼마나 찼는지 */
export const Seats = ({ order }: { order: OrderSummary }) => (
  <div className="space-y-1">
    <p className="text-sm font-semibold text-ink-soft tabular-nums">{seatsText(order)}</p>
    <span className="block h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
      <span className="block h-full rounded-full bg-brand" style={{ width: `${((order.required - order.remaining) / order.required) * 100}%` }} />
    </span>
  </div>
);

export function OrderCard({ order, role }: { order: OrderSummary; role: Role }) {
  return (
    <Card>
      <CardHead title={<Route job={order} />}>
        {role === "admin" && order.delayed && <Flag>배차 지연</Flag>}
        <StatusBadge entity="order" status={order.status} />
      </CardHead>
      <When job={order} />
      {role === "admin" && (
        <p className="text-sm text-ink-soft">
          {order.shipper}
          {order.source === "PHONE" && " · 전화 대행"}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <JobChips job={order} />
        <Fare job={order} />
      </div>
      <Seats order={order} />
      <PaneLink className={LINK} href={orderPath(role, order.orderId)}>
        주문 {order.orderId}번 보기
        <NextIcon className="size-4" />
      </PaneLink>
    </Card>
  );
}
