import { PGlite, type Transaction } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { lockDataDir } from "./lock";
import type { Db, Queryable } from "./types";

function wrap(client: PGlite | Transaction): Queryable {
  return {
    async query<T>(sql: string, params?: unknown[]) {
      return (await client.query<T>(sql, params)).rows;
    },
    async exec(sql) {
      await client.exec(sql);
    },
  };
}

/** dir을 주지 않으면 메모리에만 만든다(시험용). */
export async function openPglite(dir?: string): Promise<Db> {
  const unlock = dir ? lockDataDir(dir) : () => {};
  try {
    const client = await PGlite.create({ dataDir: dir, extensions: { btree_gist } });
    return {
      ...wrap(client),
      tx: (fn) => client.transaction((tx) => fn(wrap(tx))),
      async close() {
        await client.close();
        unlock();
      },
    };
  } catch (error) {
    unlock();
    throw error;
  }
}
