"use client";

import { useEffect, useRef, useState } from "react";
import { panePrefix, type Pane } from "@/domain/pane";
import { BOARD, SCENARIOS, type Scenario, type ScenarioId } from "@/domain/scenarios";
import type { TraceEntry } from "@/server/demo/trace";
import { RecordIcon, TruckLogo } from "@/ui/icons";
import { Notice } from "@/ui/parts";
import { CHANGED_MESSAGE } from "@/ui/use-changes";
import { TracePanel } from "./trace-panel";
import { useTrace } from "./use-trace";

const LOGINS = ["/login", "/login", "/admin/login"];
const PULSE_MS = 1_500;
/** 누를 것 없이 보기만 하는 순서를 자막에 보여 주는 시간 */
const WATCH_MS = 6_000;

const VIEWS = [
  { id: "all", label: "3분할 연동", pane: null },
  { id: "driver", label: "기사 앱 확대", pane: "2" },
  { id: "shipper", label: "배출자 확대", pane: "1" },
  { id: "admin", label: "관리자 확대", pane: "3" },
] as const satisfies { id: string; label: string; pane: Pane | null }[];

const FRAME_TITLES: Record<Pane, string> = { 1: "배출자 웹", 2: "기사 앱", 3: "관리자 관제" };

const DARK = "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-9";
const QUIET = `${DARK} border border-white/25 text-slate-100 hover:bg-white/10`;

async function post<T>(path: string, body: object = {}): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

/** 서버가 실제로 저장한 명령을 보고 어디까지 했는지 센다. */
function advance({ steps }: Scenario, step: number, entries: TraceEntry[]): number {
  for (const { kind, action } of entries) if (kind === "db" && action && steps[step]?.[2] === action) step++;
  return step;
}

/** 칸이 변경 알림을 받으면 잠깐 켜진다. */
function usePulses(frames: React.RefObject<Partial<Record<Pane, HTMLIFrameElement | null>>>) {
  const [live, setLive] = useState<Partial<Record<Pane, boolean>>>({});
  useEffect(() => {
    const timers: Partial<Record<Pane, ReturnType<typeof setTimeout>>> = {};
    const receive = ({ origin, data, source }: MessageEvent) => {
      if (origin !== window.location.origin || data !== CHANGED_MESSAGE) return;
      const pane = BOARD.find((b) => frames.current[b.pane]?.contentWindow === source)?.pane;
      if (!pane) return;
      clearTimeout(timers[pane]);
      setLive((now) => ({ ...now, [pane]: true }));
      timers[pane] = setTimeout(() => setLive((now) => ({ ...now, [pane]: false })), PULSE_MS);
    };
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      Object.values(timers).forEach(clearTimeout);
    };
  }, [frames]);
  return live;
}

/** 세 역할을 나란히 띄우고 시나리오를 시작한다. 1920×1080에서 촬영하기 좋게 배치하고, 좁은 화면에서는 한 칸씩 바꿔 본다. */
export function DemoBoard({ hasToday }: { hasToday: boolean }) {
  const [picked, setPicked] = useState<ScenarioId>(1);
  const [running, setRunning] = useState<ScenarioId | null>(null);
  const [step, setStep] = useState(0);
  const [paths, setPaths] = useState<readonly string[]>(LOGINS);
  const [shown, setShown] = useState<Pane>("1");
  const [view, setView] = useState<Pane | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(hasToday);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const frames = useRef<Partial<Record<Pane, HTMLIFrameElement | null>>>({});
  const live = usePulses(frames);

  const scenario = SCENARIOS.find((s) => s.id === picked)!;
  const active = SCENARIOS.find((s) => s.id === running);
  const { entries, clear } = useTrace((added) => active && setStep((now) => advance(active, now, added)));

  const watching = active && step < active.steps.length - 1 && !active.steps[step]![2];
  useEffect(() => {
    if (!watching) return;
    const timer = setTimeout(() => setStep((now) => now + 1), WATCH_MS);
    return () => clearTimeout(timer);
  }, [watching, step]);

  async function report(run: () => Promise<string>) {
    setMessage("");
    setFailed(false);
    try {
      setMessage(await run());
    } catch {
      setFailed(true);
      setMessage("처리하지 못했습니다. 다시 눌러 주세요.");
    }
  }

  /** 처리하는 동안에는 세 칸을 닫는다. 로그인을 바꾸는 사이에 이전 화면이 다른 주소로 옮겨 가지 않는다. */
  async function work(run: () => Promise<string>) {
    setBusy(true);
    await report(run);
    setBusy(false);
  }

  const start = () =>
    work(async () => {
      const { paths } = await post<{ paths: string[] }>("/api/demo/scenario", { id: picked });
      await Promise.all(BOARD.map(({ pane, accountId }) => post(`${panePrefix(pane)}/api/demo/login`, { accountId })));
      setPaths(paths);
      setRunning(picked);
      setStep(0);
      setFresh(true);
      return `시나리오 ${picked}을 시작했습니다. 순서대로 눌러 보세요.`;
    });

  const reset = () =>
    work(async () => {
      await post("/api/demo/reset");
      setPaths(BOARD.map(({ home }) => home));
      setRunning(null);
      setFresh(true);
      return "데이터를 처음 상태로 되돌렸습니다.";
    });

  const rush = () =>
    report(async () => {
      const { accepted, closed } = await post<{ accepted: number; closed: number }>("/api/demo/rush");
      return accepted + closed ? `${accepted}명이 확정되고 ${closed}명은 마감됐습니다.` : "답을 기다리는 제안이 없습니다. 시나리오를 다시 시작해 주세요.";
    });

  const current = running === picked ? scenario.steps[step] : undefined;
  const caption = running !== picked ? `준비: ${scenario.ready}` : current ? current[1] : "시나리오를 모두 마쳤습니다.";

  return (
    <main className={`flex min-h-dvh flex-col bg-stage ${recording ? "lg:h-dvh lg:overflow-hidden" : ""}`}>
      <section className="shrink-0 bg-studio text-white" aria-label="시연 시나리오">
        {/* 촬영하는 폭에서는 글꼴이 넓어도 늘 한 줄이다. 자리가 모자라면 시나리오 이름을 줄인다. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 min-[1800px]:flex-nowrap">
          <div className="flex shrink-0 items-center gap-2">
            <TruckLogo className="size-7" />
            <h1 className="text-base font-extrabold whitespace-nowrap">스마트배차 시연 스튜디오</h1>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap text-slate-200">가상 데이터 시연</span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 lg:mx-auto min-[1800px]:flex-nowrap">
            <fieldset className="flex min-w-0 flex-wrap gap-0.5 min-[1800px]:flex-nowrap">
              <legend className="sr-only">시나리오 고르기</legend>
              {SCENARIOS.map(({ id, title }) => (
                <label
                  key={id}
                  title={title}
                  className="relative flex min-h-11 min-w-0 items-center rounded-full px-2.5 text-[0.8125rem] min-[1800px]:text-xs font-semibold whitespace-nowrap text-slate-300 hover:bg-white/10 has-checked:bg-white has-checked:text-studio has-focus-visible:outline-2 has-focus-visible:outline-white lg:min-h-9"
                >
                  <input type="radio" name="scenario" className="absolute inset-0 cursor-pointer appearance-none rounded-full outline-none" checked={picked === id} onChange={() => setPicked(id)} />
                  <span className="truncate">
                    {id}. {title}
                  </span>
                </label>
              ))}
            </fieldset>
            <button className={`${DARK} bg-brand text-white hover:bg-brand-dark`} disabled={busy} onClick={start}>
              {running === picked ? "시나리오 다시 시작" : "시나리오 시작"}
            </button>
            {picked === 5 && running === 5 && (
              <button className={`${DARK} bg-trace-blocked text-slate-950 hover:bg-amber-400`} disabled={busy} onClick={rush}>
                10명이 동시에 수락
              </button>
            )}
            <button className={QUIET} disabled={busy} onClick={reset}>
              데이터 초기화
            </button>
          </div>
          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            <div className="flex rounded-lg border border-white/25 p-0.5" role="group" aria-label="장면 전환">
              {VIEWS.map(({ id, label, pane }) => (
                <button
                  key={id}
                  className={`min-h-8 rounded-md px-2 text-[0.8125rem] min-[1800px]:text-xs font-semibold whitespace-nowrap ${view === pane ? "bg-white text-studio" : "text-slate-300 hover:bg-white/10"}`}
                  aria-pressed={view === pane}
                  data-testid={`studio-view-${id}`}
                  onClick={() => setView(pane)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className={recording ? `${DARK} border border-trace-forbidden bg-trace-forbidden text-slate-950` : QUIET}
              aria-pressed={recording}
              data-testid="recording-mode"
              onClick={() => setRecording(!recording)}
            >
              <RecordIcon className="size-4" />
              촬영 모드
            </button>
          </div>
        </div>
      </section>

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-white px-4 py-2 lg:min-h-11">
        <p className="flex min-w-0 flex-1 basis-80 items-center gap-2.5" data-testid="studio-caption">
          <span className="shrink-0 rounded-full bg-brand px-2.5 py-0.5 text-sm font-bold whitespace-nowrap text-white">
            시나리오 {picked}
            {current && ` · ${step + 1}/${scenario.steps.length} ${current[0]}`}
          </span>
          <span className="min-w-0 font-semibold lg:truncate" title={caption}>
            {caption}
          </span>
        </p>
        {/* 촬영할 때는 자막만 남긴다. 오류는 늘 보인다. */}
        <p role="status" className={recording && !failed ? "sr-only" : `text-sm ${failed ? "font-semibold text-alert-ink" : "text-ink-soft"}`}>
          {message || "시작하면 데이터를 처음 상태로 되돌리고 세 칸에 로그인합니다."}
        </p>
      </div>

      {!recording && (
        <div className="shrink-0 space-y-2 px-4 pt-3">
          {!fresh && <Notice>오늘 운행하는 주문이 없습니다. 데이터를 초기화하면 샘플 날짜가 오늘에 맞춰집니다.</Notice>}
          <details open>
            <summary className="cursor-pointer py-1 text-sm font-semibold">진행 순서</summary>
            <p className="text-sm text-ink-soft">준비: {scenario.ready}</p>
            <ol className="list-decimal space-y-0.5 pt-1 pl-6 text-sm lg:columns-2 lg:gap-12" aria-label="진행 순서">
              {scenario.steps.map(([who, text], i) => (
                <li key={text} className={`break-inside-avoid ${current && i === step ? "font-semibold text-brand-dark" : ""}`}>
                  <strong className="pr-2 font-semibold">{who}</strong>
                  {text}
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}

      <div className="flex gap-2 px-3 pt-3 lg:hidden" role="group" aria-label="볼 화면">
        {BOARD.map(({ pane, title }) => (
          <button
            key={pane}
            className={`min-h-11 flex-1 rounded-xl border px-3 font-semibold ${shown === pane ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`}
            aria-pressed={shown === pane}
            onClick={() => setShown(pane)}
          >
            {title}
          </button>
        ))}
      </div>

      {/* 칸을 숨겨도 iframe은 그대로 두어 장면을 바꿀 때 다시 불러오지 않는다. */}
      <div className={`grid flex-1 gap-4 p-3 ${recording ? "lg:min-h-0" : "lg:min-h-[32rem]"} ${view ? "lg:grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_384px_minmax(0,1fr)]"}`}>
        {BOARD.map(({ pane, title }, i) => {
          const phone = pane === "2";
          const href = panePrefix(pane) + paths[i]!;
          return (
            <section
              key={pane}
              className={`min-h-0 min-w-0 flex-col ${shown === pane ? "flex" : "hidden"} ${!view || view === pane ? "lg:flex" : "lg:hidden"} ${
                phone ? `lg:mx-auto lg:w-full ${view ? "lg:max-w-[454px]" : "lg:max-w-[384px]"}` : "overflow-hidden rounded-xl border border-slate-300 bg-white shadow-card"
              }`}
              aria-label={`${title} 칸`}
            >
              <div className={`flex shrink-0 items-center gap-2 px-3 py-1 text-sm ${phone ? "" : "border-b border-line bg-slate-50"}`}>
                {!phone && (
                  <span className="hidden gap-1.5 lg:flex" aria-hidden="true">
                    <i className="size-2.5 rounded-full bg-red-400" />
                    <i className="size-2.5 rounded-full bg-amber-400" />
                    <i className="size-2.5 rounded-full bg-emerald-400" />
                  </span>
                )}
                <h2 className="font-bold whitespace-nowrap">{FRAME_TITLES[pane]}</h2>
                {live[pane] && (
                  <span className="flex animate-pulse items-center gap-1.5 rounded-full bg-done px-2 py-0.5 text-xs font-bold whitespace-nowrap text-done-ink" aria-hidden="true" data-testid={`live-${pane}`}>
                    <i className="size-1.5 rounded-full bg-trace-ok" />
                    실시간 반영
                  </span>
                )}
                {/* 칸이 보이지 않는 미리보기 환경에서도 쓸 수 있게 한다. */}
                <a className="ml-auto py-1 whitespace-nowrap underline" href={href} target="_blank">
                  새 창으로 열기
                </a>
              </div>
              <div
                className={`flex min-h-0 flex-1 flex-col ${phone ? "lg:rounded-[2.25rem] lg:border lg:border-slate-700 lg:bg-slate-950 lg:p-[11px] lg:shadow-xl" : ""}`}
              >
                {phone && (
                  <div className="hidden h-6 shrink-0 items-center justify-center lg:flex" aria-hidden="true">
                    <i className="h-3.5 w-24 rounded-full bg-slate-800" />
                  </div>
                )}
                {busy ? (
                  <p className={`h-[80dvh] flex-none content-center bg-white text-center text-ink-soft lg:h-auto lg:flex-1 ${phone ? "rounded-xl lg:rounded-[1.5rem]" : ""}`}>준비하고 있습니다.</p>
                ) : (
                  <iframe
                    ref={(frame) => {
                      frames.current[pane] = frame;
                    }}
                    className={`h-[80dvh] w-full flex-none bg-white lg:h-0 lg:flex-1 ${phone ? "rounded-xl lg:rounded-[1.5rem]" : ""}`}
                    title={title}
                    src={href}
                  />
                )}
              </div>
            </section>
          );
        })}
      </div>

      <TracePanel entries={entries} onClear={() => void clear()} />
    </main>
  );
}
