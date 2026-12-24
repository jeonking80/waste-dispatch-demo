import type { Role } from "@/domain/actor";
import { won } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import type { SettlementSummary } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, Facts, Flag, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { jobTitle } from "./job";

/** 상태와 따로 보여 주는 표시 */
export function SettlementFlags({ settlement: s }: { settlement: SettlementSummary }) {
  if (!s.overdue && !s.disputedBy && !s.accountChanged) return null;
  return (
    <p className="flex flex-wrap gap-2">
      {s.overdue && <Flag>연체</Flag>}
      {s.disputedBy && <Flag>이의 처리 중</Flag>}
      {s.accountChanged && <Flag>계좌 변경됨</Flag>}
    </p>
  );
}

/** 처리 중인 이의. 예: 기사 01 · 금액이 다름 */
export const disputeOf = (s: SettlementSummary): string | null =>
  s.disputedBy && `${s.disputedBy} · ${reasonLabel("settlement.dispute", s.disputeReason!)}`;

export function SettlementCard({ settlement: s, role, children }: { settlement: SettlementSummary; role: Role; children?: React.ReactNode }) {
  const dispute = disputeOf(s);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">
          {won(s.total)}
          {role === "admin" && <span className="font-normal text-stone-600"> · 정산 {s.id}번</span>}
        </h3>
        <StatusBadge entity="settlement" status={s.status} />
      </div>
      <SettlementFlags settlement={s} />
      <Facts
        items={[
          ["운행", `${jobTitle(s)} · ${s.driver}`],
          ...(role === "shipper" ? [] : ([["내는 곳", s.payer]] as [string, string][])),
          ...(role === "driver" ? [] : ([["받는 곳", s.payee]] as [string, string][])),
          ["지급 예정일", s.dueOn],
          ...(s.paid > 0 && s.paid < s.total ? ([["남은 금액", won(s.total - s.paid)]] as [string, string][]) : []),
          ...(dispute ? ([["이의", dispute]] as [string, string][]) : []),
        ]}
      />
      {children}
      {role !== "admin" && (
        <PaneLink className={LINK} href={`/settlements/${s.id}`}>
          정산 {s.id}번 보기
        </PaneLink>
      )}
    </Card>
  );
}
