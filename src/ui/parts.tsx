import { STATUS_LABELS, type Entity, type Status } from "@/domain/status";
import { CARD } from "./styles";

const TONES = {
  waiting: "bg-stone-200 text-stone-800",
  active: "bg-sky-100 text-sky-900",
  attention: "bg-amber-100 text-amber-950",
  done: "bg-emerald-100 text-emerald-900",
};

// 누군가 움직여야 하는 상태만 눈에 띄게 한다.
const TONE_OF: Partial<Record<string, keyof typeof TONES>> = {
  "order.OPEN": "active",
  "order.DONE": "done",
  "offer.PENDING": "attention",
  "offer.ACCEPTED": "done",
  "dispatch.IN_PROGRESS": "active",
  "dispatch.REPORTED": "attention",
  "dispatch.NEEDS_REVIEW": "attention",
  "dispatch.REWORK": "attention",
  "dispatch.VERIFIED": "active",
  "dispatch.SETTLED": "done",
  "settlement.UNPAID": "attention",
  "settlement.PARTIAL": "attention",
  "settlement.AWAITING_RECEIPT": "active",
  "settlement.COMPLETED": "done",
};

export function StatusBadge<E extends Entity>({ entity, status }: { entity: E; status: Status<E> }) {
  const label = (STATUS_LABELS[entity] as Record<string, string>)[status];
  return (
    <span className={`shrink-0 rounded px-2 py-0.5 text-sm font-medium whitespace-nowrap ${TONES[TONE_OF[`${entity}.${status}`] ?? "waiting"]}`} data-testid={`${entity}-status`}>
      {label}
    </span>
  );
}

/** 상태가 아니라 표시만 하는 것. 예: 배차 지연 */
export function Flag({ children }: { children: React.ReactNode }) {
  return <span className="shrink-0 rounded border border-red-800 px-2 py-0.5 text-sm font-medium whitespace-nowrap text-red-800">{children}</span>;
}

export function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <h2 className="font-semibold">
        {title}
        {count !== undefined && <span className="pl-2 font-normal text-stone-600">{count}건</span>}
      </h2>
      {children}
    </section>
  );
}

/** 목록이 비어 있으면 안내를 대신 보여 준다. */
export function CardList({ empty, children }: { empty: string; children: React.ReactNode[] }) {
  if (children.length === 0) return <p className="text-stone-600">{empty}</p>;
  return <ul className="space-y-3">{children}</ul>;
}

export function Card({ children }: { children: React.ReactNode }) {
  return <li className={`${CARD} space-y-3`}>{children}</li>;
}

export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  if (items.length === 0) return null;
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
      {items.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-stone-600">{name}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Page({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-4 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{title}</h1>
        {aside}
      </div>
      {children}
    </main>
  );
}
