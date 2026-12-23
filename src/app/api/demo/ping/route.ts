import { SYSTEM } from "@/domain/actor";
import { getDb } from "@/server/db";
import { mutate } from "@/server/events/bus";
import { demoOnly } from "@/server/http";

// M0 확인용. 변경 1건을 저장하고 모든 화면에 알린다. M2에서 실제 업무 API로 바꾼다.
export const POST = demoOnly(async () => {
  await mutate(await getDb(), (_tx, emit) => emit({ entity: "demo", entityId: "ping", action: "ping", actor: SYSTEM }));
  return Response.json({ ok: true });
});
