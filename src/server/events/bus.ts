import type { Actor } from "@/domain/actor";
import { now } from "../clock";
import type { Db, Queryable } from "../db/types";
import { record, traceCommit, withSystemTrace } from "../demo/trace";

/** 새 변경이 저장됐다는 신호. 무엇이 바뀌었는지는 받는 쪽이 자기 권한으로 DB에서 읽는다. */
type Listener = () => void;

const store = globalThis as typeof globalThis & { __wddListeners?: Set<Listener> };
const listeners = (store.__wddListeners ??= new Set<Listener>());

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listenerCount(): number {
  return listeners.size;
}

/** 한 화면의 문제가 다른 화면이나 이미 저장된 변경에 영향을 주지 않게 한다. */
function broadcast(what = "ID만 전송"): void {
  record({ kind: "sse", sse: { clients: listeners.size }, summary: `연결된 화면 ${listeners.size}개 · ${what}${listeners.size ? " → 각 화면 권한별 재조회" : ""}` });
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error) {
      console.error("변경 알림 전달 실패", error);
    }
  }
}

/** 데이터를 초기화한 뒤 부른다. 열려 있는 화면이 모두 다시 불러온다. */
export const broadcastReset = (): void => broadcast("데이터 초기화 알림");

/** 기록 1건. 화면에는 "대상:번호"만 보낸다. */
export interface NewEvent {
  entity: string;
  entityId: string | number;
  action: string;
  actor: Actor;
  orderId?: number;
  from?: string | null;
  to?: string;
  reason?: string | null;
}

export type Emit = (event: NewEvent) => Promise<void>;

/** 이 트랜잭션에 기록을 남기는 함수 */
export const emitter =
  (tx: Queryable): Emit =>
  async ({ entity, entityId, action, actor, orderId, from, to, reason }) => {
    await tx.query(
      `INSERT INTO events (entity, entity_id, order_id, action, from_status, to_status, actor_role, actor_id, reason, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [entity, String(entityId), orderId ?? null, action, from ?? null, to ?? null, actor.role, actor.id, reason ?? null, now()],
    );
  };

/**
 * 상태 변경과 변경 기록을 한 트랜잭션으로 저장하고, 저장이 끝난 뒤에만 화면에 알린다.
 * 실패하면 둘 다 되돌리고 알림도 보내지 않는다.
 */
export function mutate<T>(db: Db, fn: (tx: Queryable, emit: Emit) => Promise<T>): Promise<T> {
  return withSystemTrace(async () => {
    const started = performance.now();
    let changed = false;
    const result = await db.tx((tx) => {
      const emit = emitter(tx);
      return fn(tx, async (event) => {
        await emit(event);
        changed = true;
      });
    });
    traceCommit(started, changed);
    if (changed) broadcast();
    return result;
  });
}
