import { formatTime } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import { ALLOWED_DISTANCE_M, EVIDENCE_LABELS, LOCATION_LABELS, type Evidence } from "@/domain/report";
import { ruleOf } from "@/domain/transitions";
import type { DispatchSummary, ReportSummary } from "@/server/queries";
import { CheckIcon, WarningIcon } from "@/ui/icons";

const EVIDENCE = Object.entries(EVIDENCE_LABELS) as [Evidence, string][];

/** 지금 상태가 된 사유. 예: 이상 신고 · 물량이 다름 */
export const causeOf = ({ lastAction, lastReason }: DispatchSummary): string | null =>
  lastAction && lastReason ? `${ruleOf(lastAction).label} · ${reasonLabel(lastAction, lastReason)}` : null;

/** 정상으로 볼 수 없는 항목 */
export const problemsOf = ({ location, distance, evidence }: ReportSummary): string[] => [
  ...(distance === null ? [LOCATION_LABELS[location]] : distance > ALLOWED_DISTANCE_M ? [`허용 거리 ${ALLOWED_DISTANCE_M}m 밖`] : []),
  ...EVIDENCE.filter(([value]) => !evidence.includes(value)).map(([, label]) => `${label} 없음`),
];

/** 완료 보고를 차수대로 모두 보여 준다. */
export function Reports({ reports }: { reports: ReportSummary[] }) {
  if (reports.length === 0) return null;
  return (
    <ol className="space-y-2" aria-label="완료 보고">
      {reports.map((r) => (
        <li key={r.round} className={`flex gap-2.5 rounded-xl p-3 ${r.normal ? "bg-slate-50" : "bg-alert-soft"}`}>
          {r.normal ? <CheckIcon className="mt-0.5 size-5 text-done-ink" /> : <WarningIcon className="mt-0.5 size-5 text-alert-ink" />}
          <div className="min-w-0">
            <span className="font-bold">{r.round}차 보고</span> <span className="text-sm text-ink-soft tabular-nums">{formatTime(r.at)}</span>
            {r.distance !== null && (
              <span className="block">
                {LOCATION_LABELS[r.location]} · {r.distance.toLocaleString("ko-KR")}m
              </span>
            )}
            <span className={`block font-semibold ${r.normal ? "text-done-ink" : "text-alert-ink"}`}>{r.normal ? "위치와 증빙 정상" : problemsOf(r).join(", ")}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
