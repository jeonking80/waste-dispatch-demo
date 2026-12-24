import { formatTime } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import { ALLOWED_DISTANCE_M, EVIDENCE_LABELS, LOCATION_LABELS, type Evidence } from "@/domain/report";
import { ruleOf } from "@/domain/transitions";
import type { DispatchSummary, ReportSummary } from "@/server/queries";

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
    <ol className="space-y-2 border-l-2 border-stone-300 pl-3" aria-label="완료 보고">
      {reports.map((r) => (
        <li key={r.round}>
          <span className="font-medium">{r.round}차 보고</span> <span className="text-sm text-stone-600">{formatTime(r.at)}</span>
          {r.distance !== null && (
            <span className="block">
              {LOCATION_LABELS[r.location]} · {r.distance.toLocaleString("ko-KR")}m
            </span>
          )}
          <span className={`block ${r.normal ? "" : "font-medium text-red-800"}`}>{r.normal ? "위치와 증빙 정상" : problemsOf(r).join(", ")}</span>
        </li>
      ))}
    </ol>
  );
}
