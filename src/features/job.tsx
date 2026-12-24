import { WASTE_TYPES } from "@/domain/catalog";
import { formatSlot, won } from "@/domain/format";
import { SLOTS, kstDate } from "@/domain/schedule";
import { now } from "@/server/clock";
import type { Job } from "@/server/queries";
import { ArrowIcon, CalendarIcon, PinIcon } from "@/ui/icons";
import { Chip, Facts } from "@/ui/parts";

type When = Pick<Job, "startsAt" | "slot">;

export const jobTitle = (job: When) => formatSlot(job.startsAt, job.slot, now());

/** 줄이 바뀌어도 시간대는 나뉘지 않는다. */
export function JobTime({ job }: { job: When }) {
  const { label } = SLOTS[job.slot];
  return (
    <>
      {jobTitle(job).slice(0, -label.length)}
      <span className="whitespace-nowrap">{label}</span>
    </>
  );
}

const DAY = new Intl.DateTimeFormat("ko-KR", { day: "numeric", weekday: "long", timeZone: "Asia/Seoul" });

/** 예: 24 목요일 */
export function dayText(at: Date): string {
  const part = (type: string) => DAY.formatToParts(at).find((p) => p.type === type)!.value;
  return `${part("day")} ${part("weekday")}`;
}

const MONTH = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", timeZone: "Asia/Seoul" });

/** 예: 2026년 12월 */
export const monthText = (at: Date) => MONTH.format(at);

/** 운행 날짜별로 묶는다. 날짜 순서는 그대로 둔다. */
export function byDay<T extends When>(jobs: T[]): [day: string, jobs: T[]][] {
  const days = new Map<string, T[]>();
  for (const job of jobs) {
    const day = kstDate(job.startsAt);
    days.set(day, [...(days.get(day) ?? []), job]);
  }
  return [...days];
}

export const DayPill = ({ at }: { at: Date }) => <span className="rounded-full bg-brand px-3 py-1 text-sm font-bold text-white tabular-nums">{dayText(at)}</span>;

export const SlotPill = ({ slot }: { slot: Job["slot"] }) => (
  <span className="rounded-full bg-slot px-3 py-0.5 text-[1.1875rem] font-bold whitespace-nowrap text-white tabular-nums">{SLOTS[slot].label}</span>
);

/** 상차지 → 하차지 */
export const Route = ({ job, className = "" }: { job: Job; className?: string }) => (
  <span className={`flex flex-wrap items-center gap-x-1.5 ${className}`}>
    {job.loading}
    <ArrowIcon className="size-4 text-brand" />
    <span className="sr-only">에서</span>
    {job.unloading}
  </span>
);

export const When = ({ job }: { job: Job }) => (
  <p className="flex items-center gap-1.5 font-medium text-ink-soft">
    <CalendarIcon className="size-[1.125rem]" />
    {jobTitle(job)}
  </p>
);

export const Unloading = ({ job }: { job: Job }) => (
  <p className="flex items-start gap-1.5 text-ink-soft">
    <PinIcon className="mt-0.5 size-[1.125rem]" />
    {job.unloading}
  </p>
);

export const JobChips = ({ job, zone = true }: { job: Job; zone?: boolean }) => (
  <p className="flex flex-wrap gap-1.5">
    <Chip tone="bg-tonnage text-tonnage-ink">{job.tonnage}톤</Chip>
    <Chip>{WASTE_TYPES[job.wasteType]}</Chip>
    {zone && <Chip>{job.zone}권역</Chip>}
  </p>
);

export const Fare = ({ job }: { job: Job }) => (
  <p className="text-2xl font-extrabold text-brand tabular-nums">
    <span className="sr-only">운송료 </span>
    {won(job.fare)}
  </p>
);

/** 상세 화면의 노선과 조건 */
export function JobFacts({ job, extra = [] }: { job: Job; extra?: [string, React.ReactNode][] }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[1rem_1fr] gap-x-3">
        <span className="flex flex-col items-center pt-1.5" aria-hidden="true">
          <span className="size-3 rounded-full border-[3px] border-slot bg-white" />
          <span className="w-0.5 flex-1 bg-slate-300" />
        </span>
        <p className="pb-4">
          <span className="block text-sm text-ink-soft">상차지 · {job.zone}권역</span>
          <span className="text-lg font-bold">{job.loading}</span>
        </p>
        <span className="flex flex-col items-center" aria-hidden="true">
          <span className="h-1.5 w-0.5 bg-slate-300" />
          <span className="size-3 rounded-full bg-brand" />
        </span>
        <p>
          <span className="block text-sm text-ink-soft">하차지</span>
          <span className="text-lg font-bold">{job.unloading}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line py-3">
        <JobChips job={job} zone={false} />
        <Fare job={job} />
      </div>
      <Facts items={extra} />
    </div>
  );
}
