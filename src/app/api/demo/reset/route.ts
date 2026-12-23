import { getDb } from "@/server/db";
import { resetDb } from "@/server/db/reset";
import { demoOnly } from "@/server/http";

export const POST = demoOnly(async () => {
  await resetDb(await getDb());
  return Response.json({ ok: true });
});
