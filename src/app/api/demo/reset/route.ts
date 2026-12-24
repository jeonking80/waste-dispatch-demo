import { seedSamples } from "../../../../../db/seed/samples";
import { getDb } from "@/server/db";
import { resetDb } from "@/server/db/reset";
import { demoOnly } from "@/server/http";

/** 처음 상태로 되돌린다. samples를 false로 보내면 샘플 주문 없이 계정과 장소만 남긴다. */
export const POST = demoOnly(async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { samples?: unknown } | null;
  await resetDb(await getDb(), body?.samples === false ? undefined : seedSamples);
  return Response.json({ ok: true });
});
