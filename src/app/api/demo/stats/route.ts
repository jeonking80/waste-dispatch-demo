import { dbOpenCount, getDb } from "@/server/db";
import { listenerCount } from "@/server/events/bus";
import { demoOnly } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = demoOnly(async () => {
  const [row] = await (await getDb()).query<{ n: number }>("SELECT count(*) AS n FROM events");
  return Response.json({ events: Number(row!.n), listeners: listenerCount(), dbOpens: dbOpenCount(), pid: process.pid, runId: process.env.WDD_RUN_ID ?? null });
});
