import { AsyncLocalStorage } from "node:async_hooks";
import { describe, type Activity, type CommandName } from "@/domain/activity";
import type { Status } from "@/domain/status";
import type { Action } from "@/domain/transitions";
import { now } from "../clock";
import { CommandError, statusOf } from "../commands/error";
import { isDemoMode } from "../config";

// 서버가 실제로 한 일을 시연 보드에 보여 준다. 실행한 자리에서 부를 때만 기록하고, 만들어 낸 내용은 넣지 않는다.
// 시연 모드가 꺼져 있으면 아무것도 모으지 않는다. 메모리에만 두므로 서버를 끄면 사라진다.

const LIMIT = 80;

export interface TraceEntry {
  id: number;
  at: string;
  /** api: 명령 요청의 응답, db: 커밋한 트랜잭션, guard: 되돌린 트랜잭션, sse: 변경 신호, rush: 동시 수락 집계 */
  kind: "api" | "db" | "guard" | "sse" | "rush";
  method?: string;
  path?: string;
  action?: string;
  /** 예: 기사 01 · driver */
  actor?: string;
  httpStatus?: number;
  errorCode?: string;
  durationMs?: number;
  /** 예: PENDING → ACCEPTED */
  transition?: string;
  locks?: string[];
  summary: string;
  sse?: { clients: number };
  rush?: { requested: number; accepted: number; blocked: number; deadlocks: number };
}

interface Meta {
  method?: string;
  path?: string;
  action?: CommandName;
  actor?: string;
}

interface Scope extends Meta {
  locks: Set<string>;
  transitions: { action: Action; from: Status | null; to: Status }[];
  headline?: string;
  notes: string[];
}

// 경로마다 따로 묶인 코드가 같은 기록을 쓰도록 globalThis에 둔다.
const shared = globalThis as typeof globalThis & { __wddTrace?: { entries: TraceEntry[]; lastId: number; scopes: AsyncLocalStorage<Scope> } };
const store = (shared.__wddTrace ??= { entries: [], lastId: 0, scopes: new AsyncLocalStorage<Scope>() });

export const listTrace = (): readonly TraceEntry[] => store.entries;

/** 번호는 이어서 센다. 화면이 새 항목을 번호로 알아본다. */
export function clearTrace(): void {
  store.entries = [];
}

export function record(entry: Omit<TraceEntry, "id" | "at">): void {
  if (!isDemoMode()) return;
  store.entries = [...store.entries, { id: ++store.lastId, at: now().toISOString(), ...entry }].slice(-LIMIT);
}

export const actorLabel = (name: string, role: string) => `${name} · ${role}`;

/** fn이 하는 일을 한 요청으로 묶는다. 동시에 처리하는 다른 요청과 섞이지 않는다. */
export const withTrace = <T>(meta: Meta, fn: () => Promise<T>): Promise<T> =>
  isDemoMode() ? store.scopes.run({ ...meta, locks: new Set(), transitions: [], notes: [] }, fn) : fn();

/** 이미 묶여 있으면 그대로, 아니면 시스템이 한 일로 묶는다. */
export const withSystemTrace = <T>(fn: () => Promise<T>): Promise<T> => (store.scopes.getStore() ? fn() : withTrace({ actor: actorLabel("자동 처리", "system") }, fn));

/** 잠금 쿼리가 끝난 바로 뒤에 부른다. */
export const traceLock = (tag: string): void => void store.scopes.getStore()?.locks.add(tag);
export const traceTransition = (action: Action, from: Status | null, to: Status): void => void store.scopes.getStore()?.transitions.push({ action, from, to });
/** 행동 이름 뒤에 붙일 내용 */
export const traceNote = (text: string): void => void store.scopes.getStore()?.notes.push(text);
/** 행동 이름 대신 쓸 내용 */
export function traceHeadline(text: string): void {
  const scope = store.scopes.getStore();
  if (scope) scope.headline = text;
}

const since = (started: number) => Math.round((performance.now() - started) * 10) / 10;
const labelOf = (action: CommandName, to: Status | null) => (action === "notification.read" ? "알림 읽음" : describe(action as Activity, to));

/** 요청한 행동에 뒤따라 자동으로 바뀐 것. 같은 행동은 건수로 묶는다. */
function followUps(rest: Scope["transitions"]): string[] {
  const counts = new Map<string, number>();
  for (const { action, to } of rest) counts.set(describe(action, to), (counts.get(describe(action, to)) ?? 0) + 1);
  return [...counts].map(([label, n]) => (n > 1 ? `${label} ${n}건` : label));
}

function txFields({ action, actor, locks, transitions }: Scope) {
  const main = transitions[0];
  return {
    action: action ?? main?.action,
    actor,
    transition: main && `${main.from ?? "신규"} → ${main.to}`,
    locks: [...locks],
  };
}

/** 커밋이 끝난 뒤에 부른다. 바뀐 것이 없는 자동 점검은 남기지 않는다. */
export function traceCommit(started: number, changed: boolean): void {
  const scope = store.scopes.getStore();
  if (!scope || (!changed && !scope.action)) return;
  const fields = txFields(scope);
  const [main, ...rest] = scope.transitions;
  const headline = scope.headline ?? (fields.action && labelOf(fields.action, main?.to ?? null));
  record({ kind: "db", ...fields, durationMs: since(started), summary: [headline, ...scope.notes, ...followUps(rest), "TX COMMIT"].filter(Boolean).join(" · ") });
}

/** 되돌린 뒤에 부른다. */
export function traceRollback(started: number, error: unknown, note?: string): void {
  const scope = store.scopes.getStore();
  if (!scope) return;
  const known = error instanceof CommandError;
  record({
    kind: "guard",
    action: scope.action,
    actor: scope.actor,
    locks: [...scope.locks],
    httpStatus: statusOf(error),
    errorCode: known ? error.code : String((error as { code?: unknown } | null)?.code ?? "ERROR"),
    durationMs: since(started),
    summary: [known ? error.message : "예상하지 못한 오류", note, "TX ROLLBACK"].filter(Boolean).join(" · "),
  });
}

/** 명령 요청 1건을 묶고, 실제로 보낸 응답의 상태와 내용을 기록한다. */
export function traceApi(meta: Meta, handle: () => Promise<Response>): Promise<Response> {
  if (!isDemoMode()) return handle();
  return withTrace(meta, async () => {
    const started = performance.now();
    const add = (httpStatus: number, summary: string, errorCode?: string) => record({ kind: "api", ...meta, httpStatus, errorCode, durationMs: since(started), summary });
    try {
      const response = await handle();
      if (response.ok) add(response.status, `${meta.action ? labelOf(meta.action, null) : "명령"} 요청 처리 완료`);
      else {
        const { code, error } = (await response.clone().json()) as { code?: string; error: string };
        add(response.status, error, code);
      }
      return response;
    } catch (error) {
      add(500, "예상하지 못한 오류");
      throw error;
    }
  });
}
