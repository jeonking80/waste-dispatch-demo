import { seedSamples } from "../../../db/seed/samples";
import { dataDir } from "../config";
import { migrate } from "./migrate";
import { startSweep } from "../sweep";
import { openPglite } from "./pglite";
import { seedIfEmpty } from "./reset";
import type { Db } from "./types";

export type { Db, Queryable } from "./types";

// 개발 서버가 코드를 다시 읽어도 DB는 한 번만 연다.
const store = globalThis as typeof globalThis & { __wddDb?: Promise<Db>; __wddDbOpens?: number };

export function getDb(): Promise<Db> {
  store.__wddDb ??= open().catch((error) => {
    store.__wddDb = undefined;
    throw error;
  });
  return store.__wddDb;
}

export function dbOpenCount(): number {
  return store.__wddDbOpens ?? 0;
}

async function open(): Promise<Db> {
  const db = await openPglite(dataDir());
  try {
    await migrate(db);
    await seedIfEmpty(db, seedSamples);
  } catch (error) {
    await db.close();
    throw error;
  }
  store.__wddDbOpens = dbOpenCount() + 1;
  startSweep(db);
  return db;
}
