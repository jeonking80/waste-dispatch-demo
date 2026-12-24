import type { Role } from "@/domain/actor";
import { won } from "@/domain/format";
import type { SettlementSummary } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, Facts, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { jobTitle } from "./job";

export function SettlementCard({ settlement: s, role }: { settlement: SettlementSummary; role: Role }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{won(s.total)}</h3>
        <StatusBadge entity="settlement" status={s.status} />
      </div>
      <Facts
        items={[
          ["운행", `${jobTitle(s)} · ${s.driver}`],
          ...(role === "shipper" ? [] : ([["내는 곳", s.payer]] as [string, string][])),
          ...(role === "driver" ? [] : ([["받는 곳", s.payee]] as [string, string][])),
          ["지급 예정일", s.dueOn],
          ...(s.paid > 0 && s.paid < s.total ? ([["남은 금액", won(s.total - s.paid)]] as [string, string][]) : []),
        ]}
      />
      {role !== "admin" && (
        <PaneLink className={LINK} href={`/settlements/${s.id}`}>
          정산 {s.id}번 보기
        </PaneLink>
      )}
    </Card>
  );
}
