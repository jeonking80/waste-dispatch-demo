import type { Role } from "@/domain/actor";
import type { Action } from "@/domain/transitions";
import type { DispatchSummary, OrderSummary, ReportSummary } from "@/server/queries";
import { ConfirmCommand } from "@/ui/confirm-command";
import { Card, Facts, StatusBadge } from "@/ui/parts";
import { DispatchActions } from "./dispatch-actions";
import { Reports, causeOf } from "./reports";

/** 배출자와 관리자가 함께 쓰는 모집 마감과 주문 취소 */
export function OrderActions({ order, role, actions }: { order: OrderSummary; role: Role; actions: Action[] }) {
  if (!actions.includes("order.close") && !actions.includes("order.cancel")) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      {actions.includes("order.close") && (
        <ConfirmCommand
          role={role}
          action="order.close"
          input={{ id: order.orderId }}
          label="모집 마감"
          note={`남은 ${order.remaining}대를 더 구하지 않습니다. 이후 배차가 취소돼도 다시 모집하지 않습니다.`}
        />
      )}
      {actions.includes("order.cancel") && (
        <ConfirmCommand
          role={role}
          action="order.cancel"
          input={{ id: order.orderId }}
          label="주문 취소"
          note="확정된 배차도 함께 취소되고, 다시 배정하지 않습니다."
        />
      )}
    </div>
  );
}

/** 주문 상세의 배차 1건 */
export function DispatchItem({ dispatch: d, reports, role, actions }: { dispatch: DispatchSummary; reports: ReportSummary[]; role: Role; actions: Action[] }) {
  const cause = causeOf(d);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">
          {d.driver} · {d.vehicle}
        </h3>
        <StatusBadge entity="dispatch" status={d.status} />
      </div>
      <Facts
        items={[
          ...(d.replaced ? ([["재배정", `취소된 ${d.replaced}의 배차를 대신함`]] as [string, string][]) : []),
          ...(cause ? ([["사유", cause]] as [string, string][]) : []),
        ]}
      />
      <Reports reports={reports.filter((r) => r.dispatchId === d.id)} />
      <DispatchActions id={d.id} role={role} actions={actions} />
    </Card>
  );
}
