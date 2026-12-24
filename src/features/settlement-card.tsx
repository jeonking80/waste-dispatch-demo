import type { Role } from "@/domain/actor";
import { won } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import type { SettlementSummary } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, Facts, Flag, StatusBadge } from "@/ui/parts";
import { PRIMARY_BUTTON } from "@/ui/styles";
import { jobTitle } from "./job";

/** 상태와 따로 보여 주는 표시 */
export function SettlementFlags({ settlement: s }: { settlement: SettlementSummary }) {
  if (!s.overdue && !s.disputedBy && !s.accountChanged) return null;
  return (
    <p className="flex flex-wrap gap-1.5">
      {s.overdue && <Flag>연체</Flag>}
      {s.disputedBy && <Flag>이의 처리 중</Flag>}
      {s.accountChanged && <Flag>계좌 변경됨</Flag>}
    </p>
  );
}

/** 처리 중인 이의. 예: 기사 01 · 금액이 다름 */
export const disputeOf = (s: SettlementSummary): string | null =>
  s.disputedBy && `${s.disputedBy} · ${reasonLabel("settlement.dispute", s.disputeReason!)}`;

const Amount = ({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) => (
  <div className="min-w-0">
    <dt className="text-sm text-ink-soft">{label}</dt>
    <dd className={`text-xl font-extrabold tabular-nums ${strong ? "text-brand" : ""}`}>{won(amount)}</dd>
  </div>
);

export function SettlementCard({ settlement: s, role, children }: { settlement: SettlementSummary; role: Role; children?: React.ReactNode }) {
  const dispute = disputeOf(s);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-bold">{role === "admin" ? `정산 ${s.id}번` : jobTitle(s)}</h3>
        <StatusBadge entity="settlement" status={s.status} />
      </div>
      <SettlementFlags settlement={s} />
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
        <Amount label="정산 금액" amount={s.total} />
        <Amount label="남은 금액" amount={s.total - s.paid} strong={s.total > s.paid} />
      </dl>
      <Facts
        items={[
          role === "admin" ? ["운행", `${jobTitle(s)} · ${s.driver}`] : ["기사", s.driver],
          ...(role === "shipper" ? [] : ([["내는 곳", s.payer]] as [string, string][])),
          ...(role === "driver" ? [] : ([["받는 곳", s.payee]] as [string, string][])),
          ["지급 예정일", s.dueOn],
          ...(dispute ? ([["이의", dispute]] as [string, string][]) : []),
        ]}
      />
      {children}
      {role !== "admin" && (
        <PaneLink className={PRIMARY_BUTTON} href={`/settlements/${s.id}`}>
          정산 {s.id}번 보기
        </PaneLink>
      )}
    </Card>
  );
}

/** 정산 화면 위쪽의 네이비 배너와 그 위에 떠 있는 합계 카드 */
export function SettlementBanner({ title, items }: { title: string; items: [label: string, value: string][] }) {
  const [main, ...rest] = items;
  return (
    <div className="overflow-hidden rounded-2xl bg-linear-to-br from-banner to-banner-light p-4 @lg:p-6">
      <p className="pb-3 font-semibold text-blue-100">{title}</p>
      <dl className="grid grid-cols-2 gap-y-3 rounded-xl bg-white p-4 shadow-lg @lg:grid-cols-[2fr_1fr_1fr] @lg:divide-x @lg:divide-line">
        <div className="col-span-2 @lg:col-span-1">
          <dt className="text-sm text-ink-soft">{main![0]}</dt>
          <dd className="text-3xl font-extrabold text-brand tabular-nums">{main![1]}</dd>
        </div>
        {rest.map(([label, value]) => (
          <div key={label} className="@lg:pl-5">
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="text-xl font-extrabold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
