import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { addDays, kstDate, slotTimes } from "@/domain/schedule";
import { SCENARIO_ORDER, SCENARIO_SETTLEMENT, SCENARIOS } from "@/domain/scenarios";
import { STATUS_LABELS, statusesOf, type Entity } from "@/domain/status";
import { now, runAt, setClock } from "@/server/clock";
import { migrate } from "@/server/db/migrate";
import { openPglite } from "@/server/db/pglite";
import { resetDb, seedIfEmpty } from "@/server/db/reset";
import type { Db } from "@/server/db/types";
import { act } from "@/server/demo/act";
import { rush, startScenario } from "@/server/demo/scenarios";
import { emitter } from "@/server/events/bus";
import { countPending, hasOrdersOn, listAccountReviews, listApplicants, listDispatches, listOrders, listSettlements } from "@/server/queries";
import { expireOrders } from "@/server/sweep";
import { seedSamples } from "../../db/seed/samples";
import { ADMIN } from "../support/flow-setup";
import { reconcile } from "../support/reconcile";

let db: Db;
beforeAll(async () => {
  db = await openPglite();
  await migrate(db);
  await seedIfEmpty(db);
});
afterAll(() => db.close());
afterEach(() => setClock(null));

const TABLES: Record<Entity, string> = { order: "orders", offer: "offers", dispatch: "dispatches", settlement: "settlements" };
const count = async (sql: string) => Number((await db.query<{ n: number }>(`SELECT count(*) AS n FROM ${sql}`))[0]!.n);

describe.each(["00:05", "08:00", "14:59", "23:55"])("한국 시각 %s에 켜도", (time) => {
  const at = new Date(`2026-12-24T${time}:00+09:00`);

  test("주문 14건에 모든 상태와 표시가 1건 이상 있고, 기록과 금액이 맞는다", async () => {
    setClock(at);
    await resetDb(db, seedSamples);
    expect([await count("orders"), await count("settlements")]).toEqual([SCENARIO_ORDER - 1, SCENARIO_SETTLEMENT - 1]);
    for (const entity of Object.keys(STATUS_LABELS) as Entity[]) {
      const found = (await db.query<{ status: string }>(`SELECT DISTINCT status FROM ${TABLES[entity]}`)).map((r) => r.status);
      expect(found.sort(), entity).toEqual([...statusesOf(entity)].sort());
    }
    const settlements = await listSettlements(db, ADMIN);
    expect(settlements.filter((s) => s.overdue)).toHaveLength(1);
    expect(settlements.filter((s) => s.disputedBy)).toHaveLength(1);
    expect(settlements.filter((s) => s.accountChanged)).toHaveLength(1);
    expect((await listOrders(db, ADMIN)).filter((o) => o.delayed)).toHaveLength(1);
    expect([(await listApplicants(db)).length, (await listAccountReviews(db)).length]).toEqual([1, 1]);
    await reconcile(db, time);

    // 오늘 주문이 있고, 앞으로 일어날 일은 적지 않으며, 기록의 순서와 시각이 같다.
    expect(await hasOrdersOn(db, kstDate(at))).toBe(true);
    expect(await hasOrdersOn(db, addDays(kstDate(at), 3))).toBe(false);
    for (const table of ["events", "notifications", "orders", "dispatches", "payments"]) {
      const times = (await db.query<{ at: Date }>(`SELECT created_at AS at FROM ${table} ORDER BY id`)).map((r) => r.at.getTime());
      expect(times, table).toEqual([...times].sort((a, b) => a - b));
      expect(times.at(-1), table).toBeLessThanOrEqual(at.getTime());
    }
    // 켜자마자 도는 시각 점검이 샘플을 바꾸지 않는다.
    const before = await count("events");
    await expireOrders(db);
    expect(await count("events")).toBe(before);
  });

  test("시나리오를 이어서 시작할 수 있고, 번호가 안내와 같다", async () => {
    setClock(at);
    for (const { id } of SCENARIOS) {
      const paths = await startScenario(db, id);
      expect(await count("orders"), `시나리오 ${id}`).toBe(id === 1 ? 14 : SCENARIO_ORDER);
      expect(await count("settlements"), `시나리오 ${id}`).toBe(id === 4 ? SCENARIO_SETTLEMENT : SCENARIO_SETTLEMENT - 1);
      if (id !== 1) expect(paths[0]).toBe(id === 4 ? `/settlements/${SCENARIO_SETTLEMENT}` : `/orders/${SCENARIO_ORDER}`);
      await reconcile(db, `시나리오 ${id}`);
    }
    expect(await rush(db, SCENARIO_ORDER)).toEqual({ accepted: 3, closed: 7 });
    expect(await rush(db, SCENARIO_ORDER)).toEqual({ accepted: 0, closed: 0 });
  });
});

test("시나리오 준비는 실제 업무 규칙을 거치고, 시연하는 기사 01~03은 오늘 이후의 확정된 배차가 없다", async () => {
  await resetDb(db, seedSamples);
  const { startsAt } = slotTimes(kstDate(now()), 1);
  const busy = await db.query<{ driver_id: string; starts: Date }>("SELECT driver_id, lower(during) AS starts FROM dispatches WHERE status IN ('CONFIRMED', 'IN_PROGRESS') ORDER BY 1");
  expect(busy.map((b) => b.driver_id)).toEqual(["driver-09", "driver-10", "driver-11"]);
  expect(busy.slice(0, 2).every((b) => kstDate(b.starts) === kstDate(startsAt))).toBe(true);
});

test("시각을 정해 실행하는 일은 동시에 처리하는 다른 일의 시각을 바꾸지 않는다", async () => {
  const past = new Date("2026-12-01T00:00:00Z");
  setClock(new Date("2026-12-24T00:00:00Z"));
  const seen: string[] = [];
  await Promise.all([
    runAt(past, async () => {
      await Promise.resolve();
      seen.push(now().toISOString());
    }),
    (async () => seen.push(now().toISOString()))(),
  ]);
  expect(seen.sort()).toEqual(["2026-12-01T00:00:00.000Z", "2026-12-24T00:00:00.000Z"]);
  expect(now().toISOString()).toBe("2026-12-24T00:00:00.000Z");
});

test("관리자 메뉴의 건수는 각 화면에서 처리할 일의 건수와 같고, 연체이면서 이의가 있는 정산은 한 번만 센다", async () => {
  setClock(new Date("2026-12-24T14:59:00+09:00"));
  await resetDb(db, seedSamples);
  const expected = async () => ({
    orders: (await listOrders(db, ADMIN)).filter((o) => o.delayed).length,
    reviews: (await listDispatches(db, ADMIN)).filter((d) => d.status === "NEEDS_REVIEW").length,
    settlements: (await listSettlements(db, ADMIN)).filter((s) => s.overdue || s.disputedBy).length,
    members: (await listApplicants(db)).length + (await listAccountReviews(db)).length,
  });
  expect(await countPending(db)).toEqual({ orders: 1, reviews: 1, settlements: 2, members: 2 });
  expect(await countPending(db)).toEqual(await expected());

  // 정상으로 등록된 정산은 관리자가 할 일을 늘리지 않는다.
  const [silent] = await db.query<{ id: number }>("SELECT id FROM dispatches WHERE status = 'REPORTED' AND driver_id = 'driver-02'");
  await db.tx((tx) => act({ tx, emit: emitter(tx) }, "shipper-a", "dispatch.confirm", { id: silent!.id }));
  expect(await listSettlements(db, ADMIN, SCENARIO_SETTLEMENT)).toMatchObject([{ status: "UNPAID" }]);
  expect(await countPending(db)).toEqual({ orders: 1, reviews: 1, settlements: 2, members: 2 });

  await db.query("UPDATE settlements SET disputed_at = now(), disputed_by = 'shipper-a', dispute_reason = 'WRONG_AMOUNT' WHERE id = (SELECT min(id) FROM settlements WHERE status = 'UNPAID' AND disputed_by IS NULL)");
  expect((await listSettlements(db, ADMIN)).some((s) => s.overdue && s.disputedBy)).toBe(true);
  expect(await countPending(db)).toEqual({ orders: 1, reviews: 1, settlements: 2, members: 2 });
  expect(await countPending(db)).toEqual(await expected());
});
