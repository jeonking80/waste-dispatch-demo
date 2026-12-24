import type { Status } from "@/domain/status";
import { CheckIcon } from "@/ui/icons";

const STEPS = ["배차 확정", "운행 중", "완료 보고", "확인 완료", "정산 확정"];

/** 지금 와 있는 단계. 취소된 배차에는 단계가 없다. */
const STEP_OF: Record<Exclude<Status<"dispatch">, "CANCELLED">, number> = {
  CONFIRMED: 0,
  IN_PROGRESS: 1,
  REPORTED: 2,
  NEEDS_REVIEW: 2,
  REWORK: 2,
  VERIFIED: 3,
  SETTLED: 4,
};

/** 배차가 어디까지 왔는지 */
export function DispatchSteps({ status }: { status: Status<"dispatch"> }) {
  if (status === "CANCELLED") return null;
  const here = STEP_OF[status];
  const problem = status === "NEEDS_REVIEW" || status === "REWORK";
  return (
    <ol className="isolate grid grid-cols-5" aria-label="진행 단계">
      {STEPS.map((step, i) => {
        const done = i < here || status === "SETTLED";
        const now = i === here && !done;
        const dot = done ? "bg-brand text-white" : now ? (problem ? "bg-amber-400 text-amber-950 ring-4 ring-amber-100" : "bg-brand text-white ring-4 ring-blue-200") : "bg-slate-200 text-ink-soft";
        return (
          <li key={step} className="relative flex flex-col items-center gap-1.5 text-center" aria-current={i === here ? "step" : undefined}>
            {i > 0 && <span className={`absolute top-3.5 -z-10 right-1/2 h-0.5 w-full -translate-y-1/2 ${i <= here ? "bg-brand" : "bg-slate-200"}`} aria-hidden="true" />}
            <span className={`relative flex size-7 items-center justify-center rounded-full text-sm font-bold ${dot}`} aria-hidden="true">
              {done ? <CheckIcon className="size-4" /> : i + 1}
            </span>
            <span className={`text-xs leading-tight font-semibold ${i <= here ? "text-ink" : "text-slate-500"}`}>
              {step}
              {done && <span className="sr-only"> 끝남</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
