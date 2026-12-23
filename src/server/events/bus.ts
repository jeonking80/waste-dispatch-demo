import type { Db, Queryable } from "../db";

export interface ChangeEvent {
  id: number;
  topic: string;
}

type Listener = (event: ChangeEvent) => void;

const store = globalThis as typeof globalThis & { __wddListeners?: Set<Listener> };
const listeners = (store.__wddListeners ??= new Set<Listener>());

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listenerCount(): number {
  return listeners.size;
}

export type Emit = (topic: string, actor?: string) => Promise<void>;

/**
 * 상태 변경과 변경 기록을 한 트랜잭션으로 저장하고, 저장이 끝난 뒤에만 화면에 알린다.
 * 실패하면 둘 다 되돌리고 알림도 보내지 않는다.
 */
export async function mutate<T>(db: Db, fn: (tx: Queryable, emit: Emit) => Promise<T>): Promise<T> {
  const saved: ChangeEvent[] = [];
  const result = await db.tx((tx) =>
    fn(tx, async (topic, actor) => {
      const [row] = await tx.query<ChangeEvent>("INSERT INTO events (topic, actor) VALUES ($1, $2) RETURNING id, topic", [
        topic,
        actor ?? null,
      ]);
      saved.push(row!);
    }),
  );
  for (const event of saved) for (const listener of [...listeners]) listener(event);
  return result;
}
