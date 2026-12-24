import { seedBase } from "../../../db/seed/base";
import { now } from "../clock";
import { clearTrace } from "../demo/trace";
import { broadcastReset } from "../events/bus";
import { migrate } from "./migrate";
import type { Db, Queryable } from "./types";

/** 기본 데이터 위에 더 채울 것 */
type Fill = (tx: Queryable) => Promise<void>;

export async function seedIfEmpty(db: Db, fill?: Fill): Promise<void> {
  await db.tx(async (tx) => {
    const [row] = await tx.query("SELECT 1 FROM organizations LIMIT 1");
    if (row) return;
    await seedBase(tx);
    await fill?.(tx);
  });
}

/**
 * 처음 상태로 되돌린다. 원장은 지울 수 없으므로 DB 구조를 통째로 다시 만든다.
 * 한 트랜잭션이라 끝날 때까지 다른 요청은 기다리고, 실패하면 원래 데이터가 그대로 남는다.
 * 데모 계정은 늘 같으므로 로그인은 유지한다.
 */
export async function resetDb(db: Db, fill?: Fill): Promise<void> {
  await db.tx(async (tx) => {
    const sessions = await tx.query<Record<string, unknown>>("SELECT token_hash, scope, user_id, expires_at FROM sessions WHERE expires_at > $1", [now()]);
    await tx.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
    await migrate({ ...tx, tx: (fn) => fn(tx) });
    await seedBase(tx);
    await fill?.(tx);
    for (const s of sessions) {
      await tx.query("INSERT INTO sessions SELECT $1, $2, id, $4 FROM users WHERE id = $3", [s.token_hash, s.scope, s.user_id, s.expires_at]);
    }
  });
  clearTrace();
  broadcastReset();
}
