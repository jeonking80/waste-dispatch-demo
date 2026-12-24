"use client";

import { useState } from "react";
import { panePrefix } from "@/domain/pane";
import { BOARD, SCENARIOS, type ScenarioId } from "@/domain/scenarios";
import { TruckLogo } from "@/ui/icons";
import { DemoBadge, Notice } from "@/ui/parts";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "@/ui/styles";

const LOGINS = ["/login", "/login", "/admin/login"];

async function post<T>(path: string, body: object = {}): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

/** 세 역할을 나란히 띄우고 시나리오를 시작한다. 좁은 화면에서는 한 칸씩 바꿔 본다. */
export function DemoBoard({ hasToday }: { hasToday: boolean }) {
  const [picked, setPicked] = useState<ScenarioId>(1);
  const [running, setRunning] = useState<ScenarioId | null>(null);
  const [paths, setPaths] = useState<readonly string[]>(LOGINS);
  const [shown, setShown] = useState("1");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(hasToday);
  const [message, setMessage] = useState("");
  const scenario = SCENARIOS.find((s) => s.id === picked)!;

  /** 처리하는 동안에는 세 칸을 닫는다. 로그인을 바꾸는 사이에 이전 화면이 다른 주소로 옮겨 가지 않는다. */
  async function work(run: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await run());
    } catch {
      setMessage("처리하지 못했습니다. 다시 눌러 주세요.");
    }
    setBusy(false);
  }

  const start = () =>
    work(async () => {
      const { paths } = await post<{ paths: string[] }>("/api/demo/scenario", { id: picked });
      await Promise.all(BOARD.map(({ pane, accountId }) => post(`${panePrefix(pane)}/api/demo/login`, { accountId })));
      setPaths(paths);
      setRunning(picked);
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

  async function rush() {
    try {
      const { accepted, closed } = await post<{ accepted: number; closed: number }>("/api/demo/rush");
      setMessage(accepted + closed ? `${accepted}명이 확정되고 ${closed}명은 마감됐습니다.` : "답을 기다리는 제안이 없습니다. 시나리오를 다시 시작해 주세요.");
    } catch {
      setMessage("처리하지 못했습니다. 다시 눌러 주세요.");
    }
  }

  return (
    <main className="space-y-4 p-3">
      <section className="@container space-y-3 rounded-2xl border border-line bg-white p-4 shadow-card" aria-label="시연 시나리오">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <TruckLogo />
            <h1 className="text-xl font-extrabold">시연 보드</h1>
            <DemoBadge />
          </div>
          <button className={SECONDARY_BUTTON} disabled={busy} onClick={reset}>
            데이터 초기화
          </button>
        </div>
        {!fresh && <Notice>오늘 운행하는 주문이 없습니다. 데이터를 초기화하면 샘플 날짜가 오늘에 맞춰집니다.</Notice>}
        <fieldset>
          <legend className="sr-only">시나리오 고르기</legend>
          <div className="flex flex-wrap gap-x-5">
            {SCENARIOS.map(({ id, title }) => (
              <label key={id} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="scenario" className="size-5 accent-brand" checked={picked === id} onChange={() => setPicked(id)} />
                {id}. {title}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button className={PRIMARY_BUTTON} disabled={busy} onClick={start}>
            {running === picked ? "시나리오 다시 시작" : "시나리오 시작"}
          </button>
          {picked === 5 && running === 5 && (
            <button className={SECONDARY_BUTTON} disabled={busy} onClick={rush}>
              10명이 동시에 수락
            </button>
          )}
          <p role="status">{message || "시작하면 데이터를 처음 상태로 되돌리고 세 칸에 로그인합니다."}</p>
        </div>
        <details open>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">진행 순서</summary>
          <p className="pb-2 text-ink-soft">준비: {scenario.ready}</p>
          <ol className="list-decimal space-y-1 pl-6 lg:columns-2 lg:gap-12" aria-label="진행 순서">
            {scenario.steps.map(([who, text]) => (
              <li key={text} className="break-inside-avoid">
                <strong className="pr-2 font-semibold">{who}</strong>
                {text}
              </li>
            ))}
          </ol>
        </details>
      </section>

      <div className="flex gap-2 lg:hidden" role="group" aria-label="볼 화면">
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
      <div className="grid gap-3 lg:grid-cols-[1fr_360px_1fr]">
        {BOARD.map(({ pane, title }, i) => (
          <section key={pane} className={shown === pane ? "" : "hidden lg:block"} aria-label={`${title} 칸`}>
            <div className="flex items-baseline justify-between pb-1 text-sm">
              <h2 className="font-semibold">{title}</h2>
              {/* 칸이 보이지 않는 미리보기 환경에서도 쓸 수 있게 한다. */}
              <a className="py-1 underline" href={panePrefix(pane) + paths[i]!} target="_blank">
                새 창으로 열기
              </a>
            </div>
            {busy ? (
              <p className="h-[80dvh] content-center rounded-xl border border-slate-300 bg-white text-center text-ink-soft">준비하고 있습니다.</p>
            ) : (
              <iframe className="h-[80dvh] w-full rounded-xl border border-slate-300 bg-white" title={title} src={panePrefix(pane) + paths[i]!} />
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
