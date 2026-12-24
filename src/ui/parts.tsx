import type { Role } from "@/domain/actor";
import { STATUS_LABELS, type Entity, type Status } from "@/domain/status";
import { BackIcon, InfoIcon, WarningIcon } from "./icons";
import { PaneLink } from "./pane";
import { CARD } from "./styles";

const TONES = {
  waiting: "bg-waiting text-ink-soft",
  active: "bg-active text-active-ink",
  attention: "bg-attention text-attention-ink",
  done: "bg-done text-done-ink",
};

// 누군가 움직여야 하는 상태만 눈에 띄게 한다.
const TONE_OF: Partial<Record<string, keyof typeof TONES>> = {
  "order.OPEN": "active",
  "order.DONE": "done",
  "offer.PENDING": "attention",
  "offer.ACCEPTED": "done",
  "dispatch.CONFIRMED": "active",
  "dispatch.IN_PROGRESS": "active",
  "dispatch.REPORTED": "attention",
  "dispatch.NEEDS_REVIEW": "attention",
  "dispatch.REWORK": "attention",
  "dispatch.VERIFIED": "done",
  "dispatch.SETTLED": "done",
  "settlement.UNPAID": "attention",
  "settlement.PARTIAL": "attention",
  "settlement.AWAITING_RECEIPT": "active",
  "settlement.COMPLETED": "done",
};

const BADGE = "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap";

export function StatusBadge<E extends Entity>({ entity, status }: { entity: E; status: Status<E> }) {
  const label = (STATUS_LABELS[entity] as Record<string, string>)[status];
  return (
    <span className={`${BADGE} ${TONES[TONE_OF[`${entity}.${status}`] ?? "waiting"]}`} data-testid={`${entity}-status`}>
      {label}
    </span>
  );
}

/** 상태가 아니라 표시만 하는 것. 예: 배차 지연 */
export function Flag({ children }: { children: React.ReactNode }) {
  return <span className={`${BADGE} border border-alert bg-alert-soft text-alert-ink`}>{children}</span>;
}

export function Chip({ tone = "bg-waste text-ink-soft", children }: { tone?: string; children: React.ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${tone}`}>{children}</span>;
}

/** 놓치면 안 되는 안내 */
export function Notice({ tone = "attention", role, className = "", children }: { tone?: "attention" | "info"; role?: "status"; className?: string; children: React.ReactNode }) {
  const Icon = tone === "info" ? InfoIcon : WarningIcon;
  return (
    <div className={`flex items-start gap-2 rounded-xl p-3 text-sm font-medium ${tone === "info" ? "bg-active text-active-ink" : "bg-attention text-attention-ink"} ${className}`} role={role}>
      <Icon className="mt-px size-[1.125rem]" />
      <p className="min-w-0">{children}</p>
    </div>
  );
}

/** panel을 켜면 내용을 흰 판 위에 올린다. 카드 목록에는 켜지 않는다. */
export function Section({ title, count, panel = false, id, children }: { title: string; count?: number; panel?: boolean; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={`@container space-y-3 ${panel ? CARD : ""}`} aria-label={title}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        {title}
        {count !== undefined && <span className={`rounded-full px-2 text-sm font-semibold tabular-nums ${count ? "bg-active text-active-ink" : "bg-slate-200 text-ink-soft"}`}>{count}건</span>}
      </h2>
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-6 text-center text-ink-soft">{children}</p>
);

/** 목록이 비어 있으면 안내를 대신 보여 준다. 놓인 칸이 넓으면 두 줄로 나눈다. */
export function CardList({ empty, children }: { empty: string; children: React.ReactNode[] }) {
  if (children.length === 0) return <Empty>{empty}</Empty>;
  return <ul className="grid grid-cols-1 items-start gap-3 @3xl:grid-cols-2">{children}</ul>;
}

export function Card({ children }: { children: React.ReactNode }) {
  return <li className={`${CARD} @container min-w-0 space-y-3 only:col-span-full`}>{children}</li>;
}

/** 카드의 첫 줄: 제목과 상태 */
export function CardHead({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <h3 className="min-w-0 text-lg leading-snug font-bold">{title}</h3>
      {children && <span className="flex flex-wrap justify-end gap-1.5">{children}</span>}
    </div>
  );
}

export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  if (items.length === 0) return null;
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-5 gap-y-1.5">
      {items.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-ink-soft">{name}</dt>
          <dd className="min-w-0 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 큰 숫자 하나와 그 뜻 */
export function Kpi({ label, value, note, bar, className = "" }: { label: string; value: string; note?: React.ReactNode; bar?: string; className?: string }) {
  return (
    <div className={`relative min-w-0 overflow-hidden ${CARD} ${className}`}>
      {bar && <span className={`absolute inset-x-0 top-0 h-1 ${bar}`} aria-hidden="true" />}
      <dt className="text-sm font-semibold text-ink-soft">{label}</dt>
      <dd className="pt-1">
        <span className={`block text-2xl font-extrabold tabular-nums @3xl:text-3xl ${bar ? "" : "text-brand"}`}>{value}</span>
        {note && <span className="block pt-1 text-sm text-ink-soft">{note}</span>}
      </dd>
    </div>
  );
}

const DEMO_NOTE = "가상 데이터로 만든 시연용";

/** 어느 화면에나 하나씩 둔다. 인쇄물에도 남는다. */
export const DemoBadge = ({ className = "bg-slate-100 text-ink-soft" }: { className?: string }) => (
  <span className={`inline-block rounded-full px-2 py-0.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap ${className}`}>{DEMO_NOTE}</span>
);

interface PageProps {
  role: Role;
  title: string;
  aside?: React.ReactNode;
  /** 인쇄할 때만 맨 위에 보이는 문서 이름 */
  printTitle?: string;
  children: React.ReactNode;
}

/** 화면 1개의 제목과 본문. 제목 줄의 모양은 역할마다 다르다. */
export function Page({ role, title, aside, printTitle, children }: PageProps) {
  const documentTitle = printTitle && <p className="hidden border-b-2 border-ink pb-2 text-center text-3xl font-bold tracking-[0.5em] print:block">{printTitle}</p>;
  if (role === "admin") {
    return (
      <main className="@container">
        {/* 넓은 화면에서는 계정 바꾸기가 이 줄의 오른쪽 위에 놓인다. admin-shell을 함께 본다. */}
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-white px-4 py-2 lg:sticky lg:top-0 lg:z-10 lg:h-16 lg:px-6 lg:pr-96 print:static">
          <h1 className="text-xl font-bold">{title}</h1>
          {aside}
        </div>
        <div className="mx-auto max-w-7xl space-y-6 p-4 pb-12 lg:p-6">{children}</div>
      </main>
    );
  }
  if (role === "driver") {
    return (
      <main className="@container">
        {documentTitle}
        <div className="flex min-h-14 items-center gap-1 border-b border-line bg-white py-1 pr-4 pl-1">
          <PaneLink className="flex size-11 items-center justify-center rounded-full hover:bg-slate-100 print:hidden" href="/" aria-label="뒤로">
            <BackIcon className="size-6" />
          </PaneLink>
          <h1 className="min-w-0 flex-1 text-lg leading-snug font-bold">{title}</h1>
          {aside}
        </div>
        <div className="space-y-6 p-4">{children}</div>
      </main>
    );
  }
  return (
    <main className="@container mx-auto max-w-5xl space-y-6 p-4 pb-12 sm:p-6">
      {documentTitle}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">{title}</h1>
        {aside}
      </div>
      {children}
    </main>
  );
}
