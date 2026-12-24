import { SCENARIOS } from "@/domain/scenarios";
import { getDb } from "@/server/db";
import { startScenario } from "@/server/demo/scenarios";
import { demoOnly, notFound } from "@/server/http";

export const POST = demoOnly(async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const scenario = SCENARIOS.find((s) => s.id === body?.id);
  if (!scenario) return notFound();
  return Response.json({ paths: await startScenario(await getDb(), scenario.id) });
});
