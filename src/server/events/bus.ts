import type { Actor } from "@/domain/actor";
import { now } from "../clock";
import type { Db, Queryable } from "../db/types";

export interface ChangeEvent {
  id: number;
  topic: string;
}

export type Signal = ({ type: "change" } & ChangeEvent) | { type: "reset" };

type Listener = (signal: Signal) => void;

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
function broadcast(signal: Signal): void {
  for (const listener of [...listeners]) {
    try {
      listener(signal);
    } catch (error) {
      console.error("변경 알림 전달 실패", error);
    }
  }
}

/** 데이터를 초기화한 뒤 부른다. 열려 있는 화면이 모두 다시 불러온다. */
export function broadcastReset(): void {
  broadcast({ type: "reset" });
}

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

/**
 * 상태 변경과 변경 기록을 한 트랜잭션으로 저장하고, 저장이 끝난 뒤에만 화면에 알린다.
 * 실패하면 둘 다 되돌리고 알림도 보내지 않는다.
 */
export async function mutate<T>(db: Db, fn: (tx: Queryable, emit: Emit) => Promise<T>): Promise<T> {
  const saved: ChangeEvent[] = [];
  const result = await db.tx((tx) =>
    fn(tx, async ({ entity, entityId, action, actor, orderId, from, to, reason }) => {
      const [row] = await tx.query<ChangeEvent>(
        `INSERT INTO events (entity, entity_id, order_id, action, from_status, to_status, actor_role, actor_id, reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, topic`,
        [entity, String(entityId), orderId ?? null, action, from ?? null, to ?? null, actor.role, actor.id, reason ?? null, now()],
      );
      saved.push(row!);
    }),
  );
  for (const event of saved) broadcast({ type: "change", ...event });
  return result;
}
