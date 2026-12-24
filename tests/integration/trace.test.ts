import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { addDays, kstDate } from "@/domain/schedule";
import { act } from "@/server/demo/act";
import { rush, startScenario } from "@/server/demo/scenarios";
import { clearTrace, listTrace, traceApi, withTrace, type TraceEntry } from "@/server/demo/trace";
import { perform } from "@/server/commands/perform";
import type { CommandName } from "@/domain/activity";
import { now } from "@/server/clock";
import { migrate } from "@/server/db/migrate";
import { openPglite } from "@/server/db/pglite";
import { resetDb, seedIfEmpty } from "@/server/db/reset";
import { subscribe } from "@/server/events/bus";

const db = await openPglite();
await migrate(db);
await seedIfEmpty(db);
afterAll(() => db.close());
beforeEach(async () => {
  await resetDb(db);
  clearTrace();
});
afterEach(() => vi.unstubAllEnvs());

let no = 0;
const run = (id: string, action: CommandName, body: object, key = `key-${++no}`) =>
  withTrace({ action, actor: id }, () => perform(db, { userId: id, key, request: `${action} ${JSON.stringify(body)}` }, (context) => act(context, id, action, body as Record<string, unknown>)));
const order = (count = 1) =>
  run("shipper-a", "order.create", { loadingSiteId: "loading-01", unloadingSiteId: "unloading-01", wasteType: "CONCRETE", tonnage: 15, date: addDays(kstDate(now()), 1), slot: 1, fare: 250_000, count });
const offerOf = async (driver: string) => (await db.query<{ id: number }>("SELECT id FROM offers WHERE driver_id = $1 AND status = 'PENDING'", [driver]))[0]!.id;
const kinds = (entries: readonly TraceEntry[]) => entries.map((e) => e.kind);
/** 기록을 비우고 fn을 실행한 뒤 새로 생긴 기록만 돌려준다. */
async function traced(fn: () => Promise<unknown>) {
  clearTrace();
  await fn().catch(() => {});
  return listTrace();
}

test("커밋하면 전이, 잠금, 남은 대수를 남기고, 그 뒤에 연결된 화면 수와 함께 변경 신호를 남긴다", async () => {
  await order(2);
  const [first, second] = [await offerOf("driver-01"), await offerOf("driver-02")];
  const unsubscribe = subscribe(() => {});
  const entries = await traced(() => run("driver-01", "offer.accept", { id: first }));
  unsubscribe();
  expect(entries).toMatchObject([
    { kind: "db", action: "offer.accept", transition: "PENDING → ACCEPTED", locks: ["orders FOR NO KEY UPDATE", "vehicles FOR UPDATE"], summary: "남은 대수 2→1 · 배차 확정 · TX COMMIT" },
    { kind: "sse", sse: { clients: 1 }, summary: "연결된 화면 1개 · ID만 전송 → 각 화면 권한별 재조회" },
  ]);
  expect(entries[0]!.durationMs).toBeGreaterThan(0);
  // 정원이 차면 뒤따라 바뀐 것도 건수로 남는다.
  const waiting = (await db.query("SELECT 1 FROM offers WHERE status = 'PENDING'")).length - 1;
  const [filled] = await traced(() => run("driver-02", "offer.accept", { id: second }));
  expect(filled!.summary).toBe(`남은 대수 1→0 · 배차 확정 · 정원이 참 → 모집 마감 · 제안 마감 ${waiting}건 · TX COMMIT`);
});

test("막힌 요청은 되돌린 것으로 남기고 변경 신호는 남기지 않는다", async () => {
  await order();
  const id = await offerOf("driver-01");
  const forbidden = await traced(() => run("driver-02", "offer.accept", { id }));
  expect(kinds(forbidden)).toEqual(["guard"]);
  expect(forbidden[0]).toMatchObject({ httpStatus: 403, errorCode: "FORBIDDEN", locks: ["orders FOR NO KEY UPDATE"] });
  expect(forbidden[0]!.summary).toMatch(/TX ROLLBACK$/);
  await run("driver-01", "offer.accept", { id });
  expect(await traced(() => run("driver-01", "offer.accept", { id }))).toMatchObject([{ kind: "guard", httpStatus: 409, errorCode: "ALREADY_HANDLED" }]);
});

test("같은 요청 번호로 다시 보내면 저장된 응답을 썼다고 남기고, 변경 신호는 보내지 않는다", async () => {
  await order();
  const id = await offerOf("driver-01");
  await run("driver-01", "offer.accept", { id }, "same");
  const entries = await traced(() => run("driver-01", "offer.accept", { id }, "same"));
  expect(kinds(entries)).toEqual(["db"]);
  expect(entries[0]).toMatchObject({ locks: [], summary: "같은 요청 번호 → 저장된 응답 재사용, 중복 실행 없음 · TX COMMIT" });
});

test("정산은 받는 쪽 잠금과 조정 항목을 남긴다", async () => {
  await startScenario(db, 4);
  expect(listTrace()).toMatchObject([{ kind: "sse" }]); // 준비한 내용은 남기지 않고 초기화 알림만 남긴다.
  const pay = await traced(() => run("shipper-a", "settlement.pay", { id: 6, amount: 100_000 }));
  expect(pay[0]).toMatchObject({ transition: "UNPAID → PARTIAL", locks: ["orders FOR NO KEY UPDATE", "lockPayee(users) FOR NO KEY UPDATE"] });
  expect(await traced(() => run("shipper-a", "settlement.pay", { id: 6, amount: 900_000 }))).toMatchObject([{ kind: "guard", httpStatus: 422, errorCode: "INVALID" }]);
  await run("driver-01", "settlement.dispute", { id: 6, reason: "WRONG_QUANTITY" });
  const [resolved] = await traced(() => run("admin-01", "settlement.resolve", { id: 6, reason: "AMOUNT_CORRECTED", amount: -20_000 }));
  expect(resolved!.summary).toBe("기존 원장 불변 유지 · 조정 항목 -20,000원 INSERT · TX COMMIT");
});

test("동시에 수락한 10건은 저마다 자기 이름으로 남고, 집계는 실제 결과와 같다", async () => {
  await startScenario(db, 5);
  const entries = await traced(() => rush(db, 15));
  const of = (kind: TraceEntry["kind"]) => entries.filter((e) => e.kind === kind);
  expect(of("db").map((e) => e.summary.slice(0, 9))).toEqual(["남은 대수 3→2", "남은 대수 2→1", "남은 대수 1→0"]);
  expect(of("guard").map((e) => `${e.httpStatus} ${e.errorCode}`)).toEqual(Array(7).fill("409 ALREADY_HANDLED"));
  expect(new Set([...of("db"), ...of("guard")].map((e) => e.actor)).size).toBe(10);
  expect(entries.at(-1)).toMatchObject({
    kind: "rush",
    rush: { requested: 10, accepted: 3, blocked: 7, deadlocks: 0 },
    summary: "동시 10요청 → 확정 3건(200) · 차단 7건(409 ALREADY_HANDLED) · 교착 0건",
  });
  expect(await traced(() => rush(db, 15))).toEqual([]);
});

test("응답 기록은 실제로 보낸 상태를 쓰고, 예상하지 못한 오류도 남긴다", async () => {
  const meta = { method: "POST", path: "/api/service/commands/offer.accept", action: "offer.accept", actor: "기사 01 · driver" } as const;
  await traceApi(meta, async () => Response.json({ result: 1 }));
  const refused = await traceApi(meta, async () => Response.json({ code: "BLOCKED", error: "막힘" }, { status: 409 }));
  expect(await refused.json()).toEqual({ code: "BLOCKED", error: "막힘" }); // 기록하느라 읽어도 응답은 그대로 간다.
  await expect(traceApi(meta, async () => Promise.reject(new Error("고장")))).rejects.toThrow("고장");
  expect(listTrace().map((e) => [e.httpStatus, e.errorCode, e.summary])).toEqual([
    [200, undefined, "수락 요청 처리 완료"],
    [409, "BLOCKED", "막힘"],
    [500, undefined, "예상하지 못한 오류"],
  ]);
});

test("최근 80건만 두고, 시연 모드를 끄면 아무것도 남기지 않는다", async () => {
  const meta = { method: "POST", path: "/x" };
  for (let i = 0; i < 85; i++) await traceApi(meta, async () => Response.json({}));
  const ids = listTrace().map((e) => e.id);
  expect(ids).toHaveLength(80);
  expect(ids.at(-1)! - ids[0]!).toBe(79);
  clearTrace();
  vi.stubEnv("DEMO_MODE", "off");
  await order();
  await traceApi(meta, async () => Response.json({}));
  expect(listTrace()).toEqual([]);
});
