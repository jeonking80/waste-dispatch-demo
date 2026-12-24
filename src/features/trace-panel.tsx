"use client";

import { useState } from "react";
import type { TraceEntry } from "@/server/demo/trace";
import { LockIcon, TerminalIcon } from "@/ui/icons";

const isBlocked = (entry: TraceEntry) => entry.kind === "guard" || entry.kind === "rush" || (entry.httpStatus ?? 200) >= 400;

const FILTERS: [name: string, matches: (entry: TraceEntry) => boolean][] = [
  ["전체", () => true],
  ["DB·잠금", ({ kind }) => kind === "db" || kind === "rush"],
  ["에러·차단", isBlocked],
  ["SSE", ({ kind }) => kind === "sse"],
];

function badge({ kind, httpStatus = 200, errorCode }: TraceEntry): [label: string, color: string] {
  if (kind === "db") return ["DB TX·LOCK", "bg-trace-db"];
  if (kind === "sse") return ["SSE 전파", "bg-trace-sse"];
  if (kind === "rush") return ["동시 요청", "bg-trace-blocked"];
  const color = httpStatus < 400 ? "bg-trace-ok" : httpStatus === 403 || httpStatus >= 500 ? "bg-trace-forbidden" : "bg-trace-blocked";
  return [kind === "api" ? `API ${httpStatus}` : `${httpStatus} ${errorCode}`, color];
}

const TIME = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23", timeZone: "Asia/Seoul" });

function Row({ entry }: { entry: TraceEntry }) {
  const [label, color] = badge(entry);
  return (
    <li className="animate-[trace-in_0.5s_ease-out] border-b border-white/5 px-4 py-1.5 lg:flex lg:items-center lg:gap-3" data-kind={entry.kind}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
        <time className="text-slate-400 tabular-nums" dateTime={entry.at}>
          {TIME.format(new Date(entry.at))}
        </time>
        <span className={`rounded px-1.5 text-center font-bold whitespace-nowrap text-slate-950 lg:w-44 ${color}`}>{label}</span>
        <span className="text-slate-300 lg:w-36 lg:truncate">{entry.actor ?? (entry.kind === "api" ? "로그인 없음" : "서버")}</span>
      </div>
      <p className="min-w-0 flex-1 text-slate-50 lg:truncate" title={entry.summary}>
        {entry.kind === "api" && (
          <code className="pr-2 text-slate-400">
            {entry.method} {entry.path}
          </code>
        )}
        {entry.transition && <code className="pr-2 font-semibold text-sky-300">{entry.transition}</code>}
        {entry.summary}
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {entry.locks?.map((lock) => (
          <code key={lock} className="inline-flex items-center gap-1 rounded border border-sky-400/40 px-1.5 text-xs text-sky-200">
            <LockIcon className="size-3" />
            {lock}
          </code>
        ))}
        {entry.durationMs !== undefined && <span className="text-right text-slate-400 tabular-nums lg:w-16">{entry.durationMs}ms</span>}
      </div>
    </li>
  );
}

/** 서버가 실제로 한 일을 최신 것부터 보여 준다. */
export function TracePanel({ entries, onClear }: { entries: TraceEntry[]; onClear: () => void }) {
  const [open, setOpen] = useState(true);
  const [filter, setFilter] = useState(FILTERS[0]![0]);
  const matches = FILTERS.find(([name]) => name === filter)![1];
  const shown = entries.filter(matches).reverse();
  const small = "min-h-11 rounded-lg px-3 font-semibold lg:min-h-8";

  return (
    <section className="shrink-0 bg-trace text-[0.8125rem] text-slate-50" aria-label="실시간 기술 동작 트레이스" data-testid="trace-panel">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-white/10 px-4 py-1.5">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <TerminalIcon className="size-4.5 text-trace-ok" />
          실시간 기술 동작 트레이스
        </h2>
        <div className="flex flex-wrap gap-1" role="group" aria-label="트레이스 종류">
          {FILTERS.map(([name]) => (
            <button key={name} className={`${small} ${filter === name ? "bg-white text-slate-900" : "text-slate-300 hover:bg-white/10"}`} aria-pressed={filter === name} onClick={() => setFilter(name)}>
              {name}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-1">
          <button className={`${small} text-slate-300 hover:bg-white/10`} onClick={onClear}>
            비우기
          </button>
          <button className={`${small} text-slate-300 hover:bg-white/10`} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "접기" : "펼치기"}
          </button>
        </div>
      </div>
      {open && (
        <ol className="h-52 overflow-y-auto" aria-label="트레이스 목록" tabIndex={0}>
          {shown.map((entry) => (
            <Row key={entry.id} entry={entry} />
          ))}
          {shown.length === 0 && <li className="p-4 text-slate-400">아직 기록이 없습니다. 위 화면에서 버튼을 누르면 서버가 한 일이 여기에 나타납니다.</li>}
        </ol>
      )}
    </section>
  );
}
