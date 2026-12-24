import { clearTrace, listTrace } from "@/server/demo/trace";
import { demoOnly } from "@/server/http";

export const dynamic = "force-dynamic";

/** 최근 기술 동작 80건. 오래된 것부터 준다. */
export const GET = demoOnly(async () => Response.json({ entries: listTrace() }, { headers: { "Cache-Control": "no-store" } }));

export const DELETE = demoOnly(async () => {
  clearTrace();
  return Response.json({ ok: true });
});
