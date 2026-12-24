import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Scope } from "@/domain/accounts";
import type { Actor } from "@/domain/actor";
import type { Action } from "@/domain/transitions";
import { setClock } from "@/server/clock";
import { COMMANDS } from "@/server/commands/catalog";
import { perform } from "@/server/commands/perform";
import { allowedActions } from "@/server/commands/transition";
import { migrate } from "@/server/db/migrate";
import { resetDb, seedIfEmpty } from "@/server/db/reset";
import type { Db } from "@/server/db/types";
import { findOrder, listDispatches, listHistory, listOffers, listOrders, listSettlements } from "@/server/queries";

const shipper = (x: "a" | "b" | "c"): Actor => ({ role: "shipper", id: `shipper-${x}`, orgId: `shipper-${x}`, approved: true });
const driver = (no: string, orgId: string | null = null, approved = true): Actor => ({ role: "driver", id: `driver-${no}`, orgId, approved });
const ADMIN: Actor = { role: "admin", id: "admin-01", orgId: null, approved: true };

const ORDER = { loadingSiteId: "loading-01", unloadingSiteId: "unloading-01", wasteType: "CONCRETE", tonnage: 15, date: "2026-12-25", slot: 1, fare: 250_000, count: 1 };

/** 주문 등록부터 수령 확인까지의 업무 흐름과 조회 권한. 두 DB에서 똑같이 실행한다. */
export function flowContract(name: string, open: () => Promise<Db>) {
  describe(`업무 흐름: ${name}`, () => {
    let db: Db;
    beforeAll(async () => {
      db = await open();
      await migrate(db);
      await seedIfEmpty(db);
    });
    afterAll(() => db?.close());
    beforeEach(async () => {
      setClock(new Date("2026-12-24T09:00:00+09:00"));
      await resetDb(db);
    });
    afterEach(() => setClock(null));

    /** 화면이 부르는 것과 같은 명령을 부른다. */
    const send = (actor: Actor, action: Action, body: object, scope: Scope = actor.role === "admin" ? "admin" : "service") =>
      perform(db, { userId: actor.id!, key: randomUUID(), request: action }, (c) => COMMANDS[scope][action]!(c, actor, body as Record<string, unknown>));
    const order = async (values: Partial<typeof ORDER> = {}, by = shipper("a")) => (await send(by, "order.create", { ...ORDER, ...values })) as number;
    const offerOf = async (who: Actor, orderId: number) => (await listOffers(db, who.id!, orderId)).at(-1);
    const accept = async (who: Actor, orderId: number) => (await send(who, "offer.accept", { id: (await offerOf(who, orderId))!.id })) as number;
    const offered = async (orderId: number) =>
      (await db.query<{ driver_id: string }>("SELECT driver_id FROM offers WHERE order_id = $1 ORDER BY driver_id", [orderId])).map((r) => r.driver_id.slice(-2));
    const statuses = async (orderId: number) =>
      (await db.query<{ order: string; dispatch: string; settlement: string }>(
        `SELECT o.status AS order, d.status AS dispatch, s.status AS settlement FROM orders o LEFT JOIN dispatches d ON d.order_id = o.id
         LEFT JOIN settlements s ON s.dispatch_id = d.id WHERE o.id = $1`,
        [orderId],
      ))[0];
    const NORMAL = { location: "ARRIVED", evidence: ["PHOTO", "TICKET"] };

    test("주문 등록부터 정산 완료까지 한 바퀴를 돈다", async () => {
      const me = driver("01");
      const id = await order();
      expect(await statuses(id)).toEqual({ order: "OPEN", dispatch: null, settlement: null });
      const dispatch = await accept(me, id);
      expect(await statuses(id)).toEqual({ order: "CLOSED", dispatch: "CONFIRMED", settlement: null });
      expect(await db.query("SELECT DISTINCT status FROM offers WHERE order_id = $1 ORDER BY 1", [id])).toEqual([{ status: "ACCEPTED" }, { status: "CLOSED" }]);
      await send(me, "dispatch.start", { id: dispatch });
      expect(await send(me, "dispatch.report", { id: dispatch, ...NORMAL })).toBe("REPORTED");
      await send(shipper("a"), "dispatch.confirm", { id: dispatch });
      const settlement = (await send(ADMIN, "dispatch.settle", { id: dispatch })) as number;
      expect(await statuses(id)).toEqual({ order: "DONE", dispatch: "SETTLED", settlement: "UNPAID" });
      expect(await listSettlements(db, me)).toMatchObject([{ id: settlement, total: 250_000, paid: 0, payer: "A건설(가상)", payee: "기사 01", dueOn: "2026-12-31" }]);
      expect(await send(shipper("a"), "settlement.pay", { id: settlement, amount: 250_000 })).toBe("AWAITING_RECEIPT");
      await send(me, "settlement.receive", { id: settlement });
      expect(await statuses(id)).toEqual({ order: "DONE", dispatch: "SETTLED", settlement: "COMPLETED" });

      const history = (await listHistory(db, shipper("a"), id)).map((e) => e.action);
      expect(history).toEqual(["order.create", "offer.accept", "order.fill", "dispatch.start", "dispatch.report", "dispatch.confirm", "dispatch.settle", "order.finish", "settlement.pay", "settlement.receive"]);
      // 기사는 자기 제안, 배차, 정산의 기록만 본다.
      expect((await listHistory(db, me, id)).map((e) => e.action)).toEqual(history.filter((a) => !a.startsWith("order.")));
      expect(await listHistory(db, driver("02"), id)).toEqual([]);
    });

    test("조건에 맞는 기사에게만 제안하고, 모자라면 인접 권역까지 넓힌다", async () => {
      // 1권역 15톤 폐콘크리트 10명
      expect(await offered(await order())).toEqual(["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"]);
      // 폐목재
      expect(await offered(await order({ wasteType: "WOOD" }))).toEqual(["03", "07", "09"]);
      // 2권역에 4명이 있어 4대까지는 넓히지 않고, 5대면 1·3권역까지 넓힌다.
      expect(await offered(await order({ loadingSiteId: "loading-02", count: 4 }))).toEqual(["01", "02", "03", "08"]);
      expect(await offered(await order({ loadingSiteId: "loading-02", count: 5 }))).toHaveLength(10);
      // 4권역에는 15톤이 없어 3권역에서 찾는다.
      expect(await offered(await order({ loadingSiteId: "loading-06" }, shipper("c")))).toEqual(["06", "07", "09"]);
      // 승인 대기(12)는 조건이 맞아도 빠진다. 휴무도 마찬가지다.
      expect(await offered(await order({ loadingSiteId: "loading-02", tonnage: 25, wasteType: "WOOD" }))).toEqual([]);
      await db.query("UPDATE vehicles SET on_break = true WHERE driver_id = 'driver-01'");
      expect(await offered(await order())).not.toContain("01");
    });

    test("같은 시간에 배차가 있는 기사에게는 제안하지 않고, 이어지는 시간에는 한다", async () => {
      const first = await order();
      const second = await order();
      await accept(driver("01"), first);
      expect(await offered(await order())).not.toContain("01");
      expect(await offered(await order({ slot: 2 }))).toContain("01");
      // 먼저 받아 둔 같은 시간의 제안은 수락할 수 없고, 자리도 그대로다.
      await expect(accept(driver("01"), second)).rejects.toMatchObject({ code: "BLOCKED", message: "같은 시간대에 이미 확정된 배차가 있습니다." });
      expect(await findOrder(db, shipper("a"), second)).toMatchObject({ status: "OPEN", remaining: 1 });
      expect((await offerOf(driver("01"), second))!.status).toBe("PENDING");
    });

    test("여러 대를 모집하면 정원이 찰 때 마감하고, 모두 정산 확정돼야 종료한다", async () => {
      const id = await order({ count: 2 });
      const dispatches = [await accept(driver("01"), id)];
      expect((await statuses(id))!.order).toBe("OPEN");
      dispatches.push(await accept(driver("02"), id));
      expect((await statuses(id))!.order).toBe("CLOSED");
      await expect(accept(driver("03"), id)).rejects.toMatchObject({ code: "ALREADY_HANDLED", current: "CLOSED" });
      for (const [i, no] of ["01", "02"].entries()) {
        const target = { id: dispatches[i]! };
        await send(driver(no), "dispatch.start", target);
        await send(driver(no), "dispatch.report", { ...target, ...NORMAL });
        await send(shipper("a"), "dispatch.confirm", target);
        await send(ADMIN, "dispatch.settle", target);
        expect((await statuses(id))!.order).toBe(i ? "DONE" : "CLOSED");
      }
    });

    test("마지막 한 자리에 여럿이 동시에 수락하면 한 명만 확정된다", async () => {
      const id = await order();
      const results = await Promise.allSettled(["01", "02", "03", "04", "05"].map((no) => accept(driver(no), id)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await listDispatches(db, ADMIN, id)).toHaveLength(1);
      expect(await findOrder(db, ADMIN, id)).toMatchObject({ remaining: 0, status: "CLOSED" });
    });

    test("한 기사가 같은 시간대의 주문 여럿을 동시에 수락하면 하나만 되고, 나머지는 409로 답한다", async () => {
      const orders: number[] = [];
      for (let i = 0; i < 6; i++) orders.push(await order());
      const results = await Promise.allSettled(orders.map((id) => accept(driver("01"), id)));
      const failed = results.flatMap((r) => (r.status === "rejected" ? [r.reason] : []));
      expect(failed).toHaveLength(5);
      for (const reason of failed) expect(reason).toMatchObject({ code: "BLOCKED", message: "같은 시간대에 이미 확정된 배차가 있습니다." });
      expect((await listOrders(db, ADMIN)).map((o) => o.remaining).sort()).toEqual([0, 1, 1, 1, 1, 1]);
    });

    test("소속 기사의 운송료는 업체가 받고, 기사에게는 정산이 보이지 않는다", async () => {
      const member = driver("08", "carrier-1");
      const id = await order();
      const target = { id: await accept(member, id) };
      await send(member, "dispatch.start", target);
      await send(member, "dispatch.report", { ...target, ...NORMAL });
      await send(shipper("a"), "dispatch.confirm", target);
      const settlement = (await send(ADMIN, "dispatch.settle", target)) as number;
      expect(await listSettlements(db, ADMIN, settlement)).toMatchObject([{ payee: "가운수(가상)", driver: "기사 08" }]);
      expect(await listSettlements(db, member)).toEqual([]);
      await send(shipper("a"), "settlement.pay", { id: settlement, amount: 250_000 });
      expect(await db.query("SELECT a.payee_org_id FROM payments p JOIN payout_accounts a ON a.id = p.account_id")).toEqual([{ payee_org_id: "carrier-1" }]);
      await expect(send(member, "settlement.receive", { id: settlement })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    test("위치나 증빙이 정상이 아니면 확인 필요로 분류한다", async () => {
      for (const [i, report] of [{ ...NORMAL, location: "AWAY" }, { ...NORMAL, location: "FAILED" }, { ...NORMAL, evidence: ["PHOTO"] }].entries()) {
        const who = driver(`0${i + 1}`);
        const target = { id: await accept(who, await order()) };
        await send(who, "dispatch.start", target);
        expect(await send(who, "dispatch.report", { ...target, ...report })).toBe("NEEDS_REVIEW");
      }
      expect(await db.query("SELECT location, distance_m, verdict FROM completion_reports ORDER BY id")).toEqual([
        { location: "AWAY", distance_m: 1500, verdict: "NEEDS_REVIEW" },
        { location: "FAILED", distance_m: null, verdict: "NEEDS_REVIEW" },
        { location: "ARRIVED", distance_m: 150, verdict: "NEEDS_REVIEW" },
      ]);
    });

    test("다른 업체의 주문과 다른 기사의 배차는 볼 수도 처리할 수도 없다", async () => {
      const id = await order();
      const dispatch = await accept(driver("01"), id);
      for (const other of [shipper("b"), driver("11", "carrier-2"), driver("12", null, false)]) {
        expect(await listOrders(db, other), other.id!).toEqual([]);
        expect(await findOrder(db, other, id)).toBeNull();
        expect(await listDispatches(db, other, id)).toEqual([]);
        expect(await listHistory(db, other, id)).toEqual([]);
      }
      // 제안을 받았던 기사는 주문은 보지만 남의 배차는 보지 못한다.
      expect(await findOrder(db, driver("02"), id)).not.toBeNull();
      expect(await listDispatches(db, driver("02"), id)).toEqual([]);
      await expect(send(driver("02"), "dispatch.start", { id: dispatch })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(send(driver("02"), "offer.accept", { id: (await offerOf(driver("01"), id))!.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(send(shipper("b"), "dispatch.confirm", { id: dispatch })).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await allowedActions(db, driver("01"), "dispatch", dispatch)).toEqual(["dispatch.start", "dispatch.cancel"]);
      expect(await allowedActions(db, driver("02"), "dispatch", dispatch)).toEqual([]);
    });

    test("시작 시각이 지나면 등록도 수락도 할 수 없다", async () => {
      await expect(order({ date: "2026-12-24", slot: 1 })).rejects.toMatchObject({ code: "BLOCKED" });
      const id = await order({ date: "2026-12-24", slot: 2 });
      setClock(new Date("2026-12-24T10:00:00+09:00"));
      await expect(accept(driver("01"), id)).rejects.toMatchObject({ code: "BLOCKED", message: "운행 시작 시각이 지났습니다." });
    });

    test("잘못된 값은 저장하지 않는다", async () => {
      const bad: object[] = [
        { fare: 0 }, { fare: 1.5 }, { fare: 10_000_001 }, { fare: "100" }, { count: 0 }, { count: 11 }, { slot: 5 }, { slot: 0 }, { tonnage: 20 },
        { wasteType: "GOLD" }, { wasteType: "toString" }, { date: "2026-02-30" }, { date: "내일" }, { loadingSiteId: "unloading-01" }, { unloadingSiteId: "loading-01" }, { unloadingSiteId: null },
      ];
      for (const values of bad) await expect(send(shipper("a"), "order.create", { ...ORDER, ...values }), JSON.stringify(values)).rejects.toMatchObject({ code: "INVALID" });
      // 다른 업체의 현장으로는 등록할 수 없고, 기사는 등록할 수 없다.
      await expect(order({ loadingSiteId: "loading-03" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(order({}, driver("01"))).rejects.toMatchObject({ code: "FORBIDDEN" });
      for (const id of ["1", null, 2 ** 31, 1.5]) await expect(send(driver("01"), "dispatch.start", { id })).rejects.toMatchObject({ code: "INVALID" });
      expect(await listOrders(db, ADMIN)).toEqual([]);
    });

    test("잔액보다 많이 지급하거나 두 번 지급할 수 없다", async () => {
      const id = await order();
      const target = { id: await accept(driver("01"), id) };
      await send(driver("01"), "dispatch.start", target);
      await send(driver("01"), "dispatch.report", { ...target, ...NORMAL });
      await send(shipper("a"), "dispatch.confirm", target);
      const settlement = (await send(ADMIN, "dispatch.settle", target)) as number;
      await expect(send(ADMIN, "dispatch.settle", target)).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      const pay = (amount: number) => send(shipper("a"), "settlement.pay", { id: settlement, amount });
      await expect(pay(250_001)).rejects.toMatchObject({ code: "INVALID" });
      const results = await Promise.allSettled([pay(250_000), pay(250_000), pay(250_000)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await listSettlements(db, ADMIN, settlement)).toMatchObject([{ total: 250_000, paid: 250_000, status: "AWAITING_RECEIPT" }]);
    });
  });
}
