import type { Role } from "@/domain/actor";
import { STATUS_LABELS } from "@/domain/status";
import type { Action } from "@/domain/transitions";
import type { DispatchSummary, OrderSummary, ReportSummary } from "@/server/queries";
import { ConfirmCommand } from "@/ui/confirm-command";
import { NextIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Card, CardHead, Facts, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { DispatchActions } from "./dispatch-actions";
import { Reports, causeOf } from "./reports";

/** 배출자와 관리자가 함께 쓰는 모집 마감과 주문 취소 */
export function OrderActions({ order, role, actions }: { order: OrderSummary; role: Role; actions: Action[] }) {
  if (!actions.includes("order.close") && !actions.includes("order.cancel")) return null;
  return (
    <div className="flex flex-col gap-3 @lg:flex-row @lg:flex-wrap">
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

/** 완료를 확인한 배차의 정산. 예: 정산 6번 · 지급 대기 */
export const settlementText = (d: DispatchSummary): string | null =>
  d.status === "SETTLED" && d.settlementId ? `정산 ${d.settlementId}번 · ${STATUS_LABELS.settlement[d.settlementStatus!]}` : null;

export const SettlementLink = ({ id }: { id: number }) => (
  <PaneLink className={LINK} href={`/settlements/${id}`}>
    정산 {id}번 보기
    <NextIcon className="size-4" />
  </PaneLink>
);

/** 주문 상세의 배차 1건 */
export function DispatchItem({ dispatch: d, reports, role, actions }: { dispatch: DispatchSummary; reports: ReportSummary[]; role: Role; actions: Action[] }) {
  const cause = causeOf(d);
  const settlement = settlementText(d);
  return (
    <Card>
      <CardHead title={`${d.driver} · ${d.vehicle}`}>
        <StatusBadge entity="dispatch" status={d.status} />
      </CardHead>
      <Facts
        items={[
          ...(d.replaced ? ([["재배정", `취소된 ${d.replaced}의 배차를 대신함`]] as [string, string][]) : []),
          ...(cause ? ([["사유", cause]] as [string, string][]) : []),
          ...(settlement ? ([["정산", settlement]] as [string, string][]) : []),
        ]}
      />
      <Reports reports={reports.filter((r) => r.dispatchId === d.id)} />
      {/* 정산 1건 화면은 서비스 웹에만 있어 관리자에게는 글자로만 보여 준다. */}
      {settlement && role === "shipper" && <SettlementLink id={d.settlementId!} />}
      <DispatchActions id={d.id} role={role} actions={actions} />
    </Card>
  );
}
