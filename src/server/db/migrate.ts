import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "./types";

const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

export async function migrate(db: Omit<Db, "close">): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)");
  const done = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));
  const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  for (const name of files) {
    if (done.has(name)) continue;
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, name), "utf8");
    await db.tx(async (tx) => {
      await tx.exec(sql);
      await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    });
  }
}
