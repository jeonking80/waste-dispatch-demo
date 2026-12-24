import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Scope } from "@/domain/accounts";
import type { Actor } from "@/domain/actor";
import type { CommandName } from "@/domain/activity";
import { now, setClock } from "@/server/clock";
import { COMMANDS } from "@/server/commands/catalog";
import { perform } from "@/server/commands/perform";
import { allowedActions } from "@/server/commands/transition";
import { migrate } from "@/server/db/migrate";
import { resetDb, seedIfEmpty } from "@/server/db/reset";
import { expireOrders } from "@/server/sweep";
import { addDays } from "@/domain/schedule";
import type { Db } from "@/server/db/types";
import { listNominees } from "@/server/matching";
import { findOrder, listDispatches, listHistory, listOffers, listOrders, listReports, listSettlements } from "@/server/queries";

const shipper = (x: "a" | "b" | "c"): Actor => ({ role: "shipper", id: `shipper-${x}`, orgId: `shipper-${x}`, approved: true });
const driver = (no: string, orgId: string | null = null, approved = true): Actor => ({ role: "driver", id: `driver-${no}`, orgId, approved });
const ADMIN: Actor = { role: "admin", id: "admin-01", orgId: null, approved: true };

const ORDER = { loadingSiteId: "loading-01", unloadingSiteId: "unloading-01", wasteType: "CONCRETE", tonnage: 15, date: "2026-12-25", slot: 1, fare: 250_000, count: 1 };

/** 주문 등록부터 수령 확인까지의 업무 흐름과 조회 권한. 두 DB에서 똑같이 실행한다. */
export function flowContract(name: string, open: () => Promise<Db>, { rounds }: { rounds: number }) {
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
    const send = (actor: Actor, action: CommandName, body: object, scope: Scope = actor.role === "admin" ? "admin" : "service") =>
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

    const state = async (id: number) =>
      (await db.query<{ status: string; close_reason: string | null; remaining_count: number }>("SELECT status, close_reason, remaining_count FROM orders WHERE id = $1", [id]))[0]!;
    const pending = async (id: number) =>
      (await db.query<{ no: string }>("SELECT right(driver_id, 2) AS no FROM offers WHERE order_id = $1 AND status = 'PENDING' ORDER BY 1", [id])).map((r) => r.no);
    const cancel = (who: Actor, id: number, reason = "VEHICLE_TROUBLE") => send(who, "dispatch.cancel", { id, reason });
    const decline = async (who: Actor, orderId: number, body = {}) => send(who, "offer.decline", { id: (await offerOf(who, orderId))!.id, ...body });
    const START = new Date("2026-12-25T08:00:00+09:00");

    test("시나리오 2: 거절한 기사와 취소한 기사를 빼고 다시 제안한다", async () => {
      const id = await order();
      await decline(driver("01"), id, { reason: "DISTANCE" });
      const first = await accept(driver("02"), id);
      expect(await state(id)).toMatchObject({ status: "CLOSED", close_reason: "FULL" });
      await cancel(driver("02"), first);
      expect(await state(id)).toEqual({ status: "OPEN", close_reason: null, remaining_count: 1 });
      expect(await pending(id)).toEqual(["03", "04", "05", "06", "07", "08", "09", "10"]);
      const second = await accept(driver("03"), id);
      expect(await db.query("SELECT id, status, replaces_id FROM dispatches ORDER BY id")).toEqual([
        { id: first, status: "CANCELLED", replaces_id: null },
        { id: second, status: "CONFIRMED", replaces_id: first },
      ]);
      expect((await listHistory(db, shipper("a"), id)).map((e) => e.action)).toEqual([
        "order.create", "offer.decline", "offer.accept", "order.fill", "dispatch.cancel", "order.reopen", "order.reassign", "offer.accept", "order.fill",
      ]);
    });

    test("관리자가 취소해도 그 기사에게는 자동으로 다시 제안하지 않는다", async () => {
      const id = await order();
      await cancel(ADMIN, await accept(driver("01"), id), "ADMIN_DECISION");
      expect(await pending(id)).not.toContain("01");
    });

    test("일부만 거절하면 그대로 두고, 모두 거절하면 관리자가 지정할 때까지 제안이 없다", async () => {
      const id = await order({ wasteType: "WOOD" }); // 03, 07, 09
      for (const no of ["03", "07", "09"]) await decline(driver(no, no === "09" ? "carrier-1" : null), id);
      expect(await state(id)).toMatchObject({ status: "OPEN", remaining_count: 1 });
      expect(await listOrders(db, ADMIN)).toMatchObject([{ orderId: id, delayed: true }]);

      const nominate = (driverId: string, by = ADMIN) => send(by, "order.reassign", { id, driverId }, "admin");
      expect((await listNominees(db, id)).map((n) => [n.id, n.past])).toEqual([["driver-03", "DECLINED"], ["driver-07", "DECLINED"], ["driver-09", "DECLINED"]]);
      await expect(nominate("driver-01")).rejects.toMatchObject({ code: "BLOCKED" }); // 폐목재를 싣지 못한다
      await expect(nominate("driver-07", shipper("a"))).rejects.toMatchObject({ code: "FORBIDDEN" });
      await nominate("driver-07");
      await expect(nominate("driver-07")).rejects.toMatchObject({ code: "BLOCKED" }); // 이미 답을 기다리는 중
      expect(await pending(id)).toEqual(["07"]);
      expect(await listOrders(db, ADMIN)).toMatchObject([{ delayed: false }]);
      await accept(driver("07"), id);
      expect((await state(id)).status).toBe("CLOSED");
    });

    test("관리자는 권역이 다른 기사도 지정할 수 있지만 휴무이거나 승인되지 않은 기사는 지정할 수 없다", async () => {
      const id = await order({ loadingSiteId: "loading-06", tonnage: 25 }, shipper("c")); // 4권역 25톤: 11만 해당
      await decline(driver("11", "carrier-2"), id);
      expect((await listNominees(db, id)).map((n) => n.id)).toEqual(["driver-11"]); // 12는 승인 대기
      await send(driver("11", "carrier-2"), "vehicle.startBreak", {});
      expect(await listNominees(db, id)).toEqual([]);
      const far = await order({ loadingSiteId: "loading-06" }, shipper("c")); // 15톤은 3권역에서 찾는다
      expect((await listNominees(db, far)).map((n) => n.id)).toContain("driver-01");
    });

    test("직접 마감하면 남은 제안을 마감하고, 배차가 취소돼도 다시 열지 않는다", async () => {
      const id = await order({ count: 2 });
      const dispatch = await accept(driver("01"), id);
      await send(shipper("a"), "order.close", { id });
      expect(await state(id)).toEqual({ status: "CLOSED", close_reason: "MANUAL", remaining_count: 1 });
      expect(await pending(id)).toEqual([]);
      await expect(accept(driver("02"), id)).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      await expect(send(ADMIN, "order.reassign", { id, driverId: "driver-02" })).rejects.toMatchObject({ code: "BLOCKED" });
      await cancel(driver("01"), dispatch);
      expect((await state(id)).status).toBe("DONE");
      expect(await pending(id)).toEqual([]);
    });

    test("확정된 배차 없이 마감하면 바로 종료한다", async () => {
      const id = await order();
      await send(ADMIN, "order.close", { id });
      expect((await state(id)).status).toBe("DONE");
    });

    test("주문을 취소하면 확정된 배차와 제안도 끝나고 다시 배정하지 않는다", async () => {
      const id = await order({ count: 3 });
      const mine = await accept(driver("01"), id);
      const other = await accept(driver("02"), id);
      await expect(send(shipper("a"), "order.cancel", { id })).rejects.toMatchObject({ code: "INVALID_REASON" });
      await expect(send(shipper("b"), "order.cancel", { id, reason: "WRONG_ENTRY" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await send(shipper("a"), "order.cancel", { id, reason: "WRONG_ENTRY" });
      expect((await state(id)).status).toBe("CANCELLED");
      expect(await pending(id)).toEqual([]);
      expect((await listDispatches(db, ADMIN, id)).map((d) => d.status)).toEqual(["CANCELLED", "CANCELLED"]);
      await expect(send(driver("01"), "dispatch.start", { id: mine })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });

      const running = await order({ slot: 2 });
      await send(driver("02"), "dispatch.start", { id: await accept(driver("02"), running) });
      await expect(send(shipper("a"), "order.cancel", { id: running, reason: "WRONG_ENTRY" })).rejects.toMatchObject({ code: "BLOCKED" });
      expect(other).toBeGreaterThan(0);
    });

    test("시작 시각이 지나면 점검할 때 모집을 마감하고, 확정된 배차는 그대로 둔다", async () => {
      const empty = await order();
      const partial = await order({ count: 2 });
      const dispatch = await accept(driver("01"), partial);
      const later = await order({ slot: 2 });
      setClock(new Date(START.getTime() - 1));
      await expireOrders(db);
      expect((await state(empty)).status).toBe("OPEN");
      setClock(START);
      await expireOrders(db);
      await expireOrders(db); // 되풀이해도 같다
      expect((await state(empty)).status).toBe("DONE");
      expect(await state(partial)).toMatchObject({ status: "CLOSED", close_reason: "EXPIRED" });
      expect((await state(later)).status).toBe("OPEN");
      expect([...(await pending(empty)), ...(await pending(partial))]).toEqual([]);
      await send(driver("01"), "dispatch.start", { id: dispatch });
      expect((await db.query("SELECT 1 FROM events WHERE action = 'order.expire'")).length).toBe(2);
    });

    test("점검이 돌기 전이라도 시작 시각이 지났으면 재배정과 지정을 하지 않는다", async () => {
      const full = await order();
      const fullDispatch = await accept(driver("01"), full);
      const open = await order({ count: 2 });
      const openDispatch = await accept(driver("02"), open);
      setClock(START);
      await expect(send(ADMIN, "order.reassign", { id: open, driverId: "driver-03" })).rejects.toMatchObject({ code: "BLOCKED" });
      await cancel(driver("01"), fullDispatch);
      await cancel(driver("02"), openDispatch);
      for (const id of [full, open]) {
        expect((await state(id)).status).toBe("DONE");
        expect(await pending(id)).toEqual([]);
      }
      expect((await db.query("SELECT 1 FROM events WHERE action = 'order.reassign'")).length).toBe(0);
    });

    test("휴무는 새 제안만 막고, 이미 받은 제안은 수락할 수 있다", async () => {
      const before = await order();
      await send(driver("01"), "vehicle.startBreak", {});
      await send(driver("01"), "vehicle.startBreak", {}); // 다시 눌러도 기록은 한 번
      expect(await offered(await order({ slot: 2 }))).not.toContain("01");
      await accept(driver("01"), before);
      await send(driver("01"), "vehicle.endBreak", {});
      expect(await offered(await order({ slot: 3 }))).toContain("01");
      expect(await db.query("SELECT action FROM events WHERE entity = 'vehicle' ORDER BY id")).toEqual([{ action: "vehicle.startBreak" }, { action: "vehicle.endBreak" }]);
      await expect(send(driver("12", null, false), "vehicle.startBreak", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(send(shipper("a"), "vehicle.startBreak", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    test("사유는 정해진 목록에서만 받고, 관리자용 사유는 기사가 고를 수 없다", async () => {
      const id = await order();
      await expect(decline(driver("01"), id, { reason: "자유 입력" })).rejects.toMatchObject({ code: "INVALID_REASON" });
      await decline(driver("01"), id);
      const dispatch = await accept(driver("02"), id);
      for (const reason of [undefined, "ADMIN_DECISION", "NOPE"]) await expect(send(driver("02"), "dispatch.cancel", { id: dispatch, reason })).rejects.toMatchObject({ code: "INVALID_REASON" });
      expect(await db.query("SELECT status, decline_reason FROM offers WHERE driver_id = 'driver-01'")).toEqual([{ status: "DECLINED", decline_reason: null }]);
    });

    test("상대에게만 알리고, 읽음은 화면에 보인 것까지만 바꾼다", async () => {
      const messages = async (userId: string) =>
        (await db.query<{ message: string }>("SELECT message FROM notifications WHERE user_id = $1 AND read_at IS NULL ORDER BY id", [userId])).map((n) => n.message);
      const id = await order({}, ADMIN);
      expect(await db.query("SELECT source FROM orders WHERE id = $1", [id])).toEqual([{ source: "PHONE" }]);
      const dispatch = await accept(driver("01"), id);
      await cancel(ADMIN, dispatch, "ADMIN_DECISION");
      expect(await messages("shipper-a")).toEqual(["관리자가 주문을 대신 등록했습니다.", "기사가 수락해 배차가 확정됐습니다.", "확정된 배차가 취소됐습니다."]);
      expect(await messages("driver-01")).toEqual(["새 제안이 왔습니다.", "관리자가 배차를 취소했습니다."]);
      expect(await messages("shipper-b")).toEqual([]);
      const [seen] = await db.query<{ id: number }>("SELECT min(id) AS id FROM notifications WHERE user_id = 'shipper-a'");
      await send(shipper("a"), "notification.read", { upTo: seen!.id });
      expect(await messages("shipper-a")).toHaveLength(2);
      expect(await messages("driver-01")).toHaveLength(2);
    });

    test(`3대 모집에 10명이 동시에 수락해도 항상 3건만 확정된다 (${rounds}회)`, { timeout: 120_000 }, async () => {
      const drivers = Array.from({ length: 10 }, (_, i) => driver(String(i + 1).padStart(2, "0")));
      for (let round = 0; round < rounds; round++) {
        const id = await order({ count: 3, date: addDays("2026-12-25", round) });
        const offers = await db.query<{ id: number; driver_id: string }>("SELECT id, driver_id FROM offers WHERE order_id = $1", [id]);
        expect(offers).toHaveLength(10);
        const results = await Promise.allSettled(drivers.map((d) => send(d, "offer.accept", { id: offers.find((o) => o.driver_id === d.id)!.id })));
        const failed = results.flatMap((r) => (r.status === "rejected" ? [r.reason] : []));
        expect(failed).toHaveLength(7);
        for (const reason of failed) expect(reason).toMatchObject({ code: "ALREADY_HANDLED", current: "CLOSED" });
        expect(await state(id)).toEqual({ status: "CLOSED", close_reason: "FULL", remaining_count: 0 });
        expect(await db.query("SELECT status, count(*)::int AS n FROM offers WHERE order_id = $1 GROUP BY 1 ORDER BY 1", [id])).toEqual([{ status: "ACCEPTED", n: 3 }, { status: "CLOSED", n: 7 }]);
        expect(await listDispatches(db, ADMIN, id)).toHaveLength(3);
      }
    });

    test("점검하는 사이에 사라진 주문이 있어도 나머지는 마감한다", async () => {
      const id = await order();
      setClock(START);
      await expireOrders({ ...db, query: async () => [{ id: 999 }, { id }] as never, tx: (fn) => db.tx(fn) });
      expect((await state(id)).status).toBe("DONE");
    });

    const running = async (who: Actor, orderId: number) => {
      const id = await accept(who, orderId);
      await send(who, "dispatch.start", { id });
      return id;
    };
    const statusOf = async (id: number) => (await db.query<{ status: string }>("SELECT status FROM dispatches WHERE id = $1", [id]))[0]!.status;

    test("시나리오 3: 위치 이상으로 보고하면 보완을 요청하고, 다시 보고하면 확인 완료로 이어진다", async () => {
      const me = driver("01");
      const orderId = await order();
      const id = await running(me, orderId);
      expect(await send(me, "dispatch.report", { id, ...NORMAL, location: "FAILED" })).toBe("NEEDS_REVIEW");
      await expect(send(shipper("a"), "dispatch.confirm", { id })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      await expect(send(ADMIN, "dispatch.requestRework", { id })).rejects.toMatchObject({ code: "INVALID_REASON" });
      await send(ADMIN, "dispatch.requestRework", { id, reason: "LOCATION_CHECK" });
      expect(await listDispatches(db, me, orderId)).toMatchObject([{ status: "REWORK", lastAction: "dispatch.requestRework", lastReason: "LOCATION_CHECK" }]);
      expect(await send(me, "dispatch.report", { id, ...NORMAL })).toBe("REPORTED");
      await send(shipper("a"), "dispatch.confirm", { id });
      await send(ADMIN, "dispatch.settle", { id });
      expect(await statuses(orderId)).toEqual({ order: "DONE", dispatch: "SETTLED", settlement: "UNPAID" });
      // 이전 보고는 고치지 않고 차수를 더해 남긴다. 볼 수 있는 사람에게만 보인다.
      const rounds = [{ dispatchId: id, round: 1, location: "FAILED", distance: null, normal: false }, { dispatchId: id, round: 2, location: "ARRIVED", distance: 150, normal: true }];
      for (const who of [me, shipper("a"), ADMIN]) expect(await listReports(db, who, orderId)).toMatchObject(rounds);
      for (const who of [driver("02"), shipper("b")]) expect(await listReports(db, who, orderId)).toEqual([]);
    });

    test("위치와 증빙의 모든 조합에서 보고를 막지 않고, 모두 정상일 때만 확인 대기로 넘긴다", async () => {
      const me = driver("01");
      const orderId = await order();
      const id = await running(me, orderId);
      const combos = ["FAILED", "AWAY", "ARRIVED"].flatMap((location) => [[], ["PHOTO"], ["TICKET"], ["PHOTO", "TICKET"]].map((evidence) => ({ location, evidence })));
      for (const combo of combos) {
        const normal = combo.location === "ARRIVED" && combo.evidence.length === 2;
        expect(await send(me, "dispatch.report", { id, ...combo }), JSON.stringify(combo)).toBe(normal ? "REPORTED" : "NEEDS_REVIEW");
        if (!normal) await send(ADMIN, "dispatch.requestRework", { id, reason: "LOCATION_CHECK" });
      }
      expect((await listReports(db, ADMIN, orderId)).map(({ round, location, evidence }) => ({ round, location, evidence }))).toEqual(combos.map((c, i) => ({ round: i + 1, ...c })));
    });

    test("배출자가 이상을 신고하면 관리자가 정상 처리할 때까지 멈추고, 응답이 없으면 관리자가 대신 확인한다", async () => {
      const [first, second] = [await order(), await order({ slot: 2 })];
      const [flagged, silent] = [await running(driver("01"), first), await running(driver("02"), second)];
      for (const [who, id] of [[driver("01"), flagged], [driver("02"), silent]] as const) await send(who, "dispatch.report", { id, ...NORMAL });

      const flag = { id: flagged, reason: "WRONG_QUANTITY" };
      await expect(send(shipper("a"), "dispatch.flag", { id: flagged })).rejects.toMatchObject({ code: "INVALID_REASON" });
      for (const who of [shipper("b"), driver("01")]) await expect(send(who, "dispatch.flag", flag)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await send(shipper("a"), "dispatch.flag", flag);
      expect(await listDispatches(db, ADMIN, first)).toMatchObject([{ status: "NEEDS_REVIEW", lastAction: "dispatch.flag", lastReason: "WRONG_QUANTITY" }]);
      await expect(send(shipper("a"), "dispatch.confirm", { id: flagged })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      await expect(send(ADMIN, "dispatch.confirmFor", { id: flagged, reason: "NO_RESPONSE" })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      await send(ADMIN, "dispatch.approve", { id: flagged, reason: "VERIFIED_BY_PHONE" });

      await expect(send(ADMIN, "dispatch.confirmFor", { id: silent })).rejects.toMatchObject({ code: "INVALID_REASON" });
      await send(ADMIN, "dispatch.confirmFor", { id: silent, reason: "NO_RESPONSE" });
      for (const id of [flagged, silent]) expect(await statusOf(id)).toBe("VERIFIED");
      const messages = await db.query<{ message: string }>("SELECT message FROM notifications WHERE user_id = 'driver-01' ORDER BY id");
      expect(messages.map((m) => m.message).slice(-2)).toEqual(["배출자가 이상을 신고해 관리자가 확인하고 있습니다.", "관리자가 정상으로 처리했습니다."]);
    });

    test("회수하면 정산이 생기지 않고, 시작 시각 전이면 다른 기사에게 다시 제안한다", async () => {
      const id = await order();
      const revoked = await running(driver("01"), id);
      const revoke = (dispatch: number, by = ADMIN) => send(by, "dispatch.revoke", { id: dispatch, reason: "BREAKDOWN" }, "admin");
      await expect(revoke(revoked, driver("01"))).rejects.toMatchObject({ code: "FORBIDDEN" });
      await revoke(revoked);
      expect(await state(id)).toEqual({ status: "OPEN", close_reason: null, remaining_count: 1 });
      expect(await pending(id)).toEqual(["02", "03", "04", "05", "06", "07", "08", "09", "10"]);
      await expect(send(ADMIN, "dispatch.settle", { id: revoked })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      await expect(send(driver("01"), "dispatch.report", { id: revoked, ...NORMAL })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });

      // 확인 필요와 보완 요청에서도 회수할 수 있고, 정상 보고와 확인 완료 뒤에는 할 수 없다.
      const next = await running(driver("02"), id);
      await send(driver("02"), "dispatch.report", { id: next, ...NORMAL, evidence: [] });
      await revoke(next);
      const last = await running(driver("03"), id);
      await send(driver("03"), "dispatch.report", { id: last, ...NORMAL, evidence: [] });
      await send(ADMIN, "dispatch.requestRework", { id: last, reason: "PHOTO_MISSING" });
      await send(driver("03"), "dispatch.report", { id: last, ...NORMAL });
      await expect(revoke(last)).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      await send(shipper("a"), "dispatch.confirm", { id: last });
      await expect(revoke(last)).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      await send(ADMIN, "dispatch.settle", { id: last });
      expect(await db.query("SELECT dispatch_id FROM settlements")).toEqual([{ dispatch_id: last }]);
      expect((await db.query<{ replaces_id: number }>("SELECT replaces_id FROM dispatches ORDER BY id")).map((d) => d.replaces_id)).toEqual([null, revoked, next]);
    });

    test("시작 시각 뒤에 회수하면 다시 모집하지 않고, 남은 배차가 없을 때만 주문을 종료한다", async () => {
      const id = await order({ count: 2 });
      const one = await running(driver("01"), id);
      const two = await running(driver("02"), id);
      setClock(START);
      await send(ADMIN, "dispatch.revoke", { id: one, reason: "ACCIDENT" });
      expect(await state(id)).toEqual({ status: "CLOSED", close_reason: "FULL", remaining_count: 1 });
      expect(await pending(id)).toEqual([]);
      await send(ADMIN, "dispatch.revoke", { id: two, reason: "ACCIDENT" });
      expect((await state(id)).status).toBe("DONE");
      expect(await db.query("SELECT 1 FROM settlements")).toEqual([]);
    });

    test("모든 업무가 동시에 섞여도 자리 수, 상태, 정산이 어긋나지 않는다", { timeout: 90_000 }, async () => {
      let seed = 7;
      const pick = <T>(items: readonly T[]): T => items[(seed = (seed * 48271) % 2147483647) % items.length]!;
      const expected = ["ALREADY_HANDLED", "BLOCKED", "FORBIDDEN"];
      const done = new Set<string>();
      const as = (id: string) => driver(id.slice(-2));
      /** 배차 상태마다 할 수 있는 일. 앞으로 나아가는 일을 더 자주 고른다. */
      type Step = [CommandName, Actor | "driver", object?];
      const STEPS: Record<string, Step[]> = {
        CONFIRMED: [["dispatch.start", "driver"], ["dispatch.start", "driver"], ["dispatch.cancel", "driver", { reason: "HEALTH" }], ["dispatch.cancel", ADMIN, { reason: "ADMIN_DECISION" }]],
        IN_PROGRESS: [["dispatch.report", "driver", NORMAL], ["dispatch.report", "driver", { ...NORMAL, location: "AWAY" }], ["dispatch.revoke", ADMIN, { reason: "ACCIDENT" }]],
        REPORTED: [["dispatch.confirm", shipper("a")], ["dispatch.confirmFor", ADMIN, { reason: "NO_RESPONSE" }], ["dispatch.flag", shipper("a"), { reason: "WRONG_QUANTITY" }]],
        NEEDS_REVIEW: [["dispatch.approve", ADMIN, { reason: "LOCATION_ERROR" }], ["dispatch.requestRework", ADMIN, { reason: "PHOTO_MISSING" }], ["dispatch.revoke", ADMIN, { reason: "NOT_ACCEPTED" }]],
        REWORK: [["dispatch.report", "driver", NORMAL], ["dispatch.revoke", ADMIN, { reason: "NOT_ACCEPTED" }]],
        VERIFIED: [["dispatch.settle", ADMIN]],
      };
      for (let round = 0; round < 12; round++) {
        setClock(new Date("2026-12-24T09:00:00+09:00"));
        await resetDb(db);
        for (let i = 0; i < 4; i++) await order({ count: pick([1, 2, 3]), slot: pick([1, 1, 2]) });
        for (let step = 0; step < 10; step++) {
          if (step === 8) setClock(START);
          const orders = (await db.query<{ id: number }>("SELECT id FROM orders ORDER BY id")).map((o) => o.id);
          const offers = await db.query<{ id: number; driver_id: string }>("SELECT id, driver_id FROM offers WHERE status = 'PENDING' ORDER BY id");
          const dispatches = await db.query<{ id: number; driver_id: string; status: string }>("SELECT id, driver_id, status FROM dispatches WHERE status NOT IN ('CANCELLED', 'SETTLED') ORDER BY id");
          const run = async (who: Actor, action: CommandName, body: object) => (await send(who, action, body), done.add(action));
          const onDispatch = () => {
            const { id, driver_id, status } = pick(dispatches);
            const [action, who, body] = pick(STEPS[status]!);
            return run(who === "driver" ? as(driver_id) : who, action, { id, ...body });
          };
          const onOffer = (action: CommandName) => {
            const { id, driver_id } = pick(offers);
            return run(as(driver_id), action, { id });
          };
          const anyDriver = () => `driver-${pick(["01", "02", "03", "04", "05"])}`;
          const actions: (() => Promise<unknown>)[] = Array.from({ length: 12 }, () =>
            pick([
              ...(offers.length ? [...Array(5).fill(() => onOffer("offer.accept")), () => onOffer("offer.decline")] : []),
              ...(dispatches.length ? Array(8).fill(onDispatch) : []),
              () => run(ADMIN, "order.reassign", { id: pick(orders), driverId: anyDriver() }),
              () => run(as(anyDriver()), pick(["vehicle.startBreak", "vehicle.endBreak"] as const), {}),
              ...(step < 8 ? [() => run(shipper("a"), "order.create", { ...ORDER, count: pick([1, 2]), slot: pick([1, 2]) })] : []),
              ...(step > 5 ? [() => run(shipper("a"), "order.close", { id: pick(orders) }), () => run(ADMIN, "order.cancel", { id: pick(orders), reason: "WRONG_ENTRY" })] : []),
              () => expireOrders(db),
            ]),
          );
          for (const result of await Promise.allSettled(actions.map((act) => act()))) if (result.status === "rejected") expect(expected, String(result.reason)).toContain(result.reason.code);

          const rows = await db.query<{ status: string; close_reason: string | null; upcoming: boolean; remaining: number; seats: number; live: number; unfinished: number; pending: number }>(
            `SELECT o.status, o.close_reason, o.starts_at > $1 AS upcoming, o.remaining_count AS remaining, o.required_count - o.remaining_count AS seats,
                    (SELECT count(*) FROM dispatches d WHERE d.order_id = o.id AND d.status <> 'CANCELLED')::int AS live,
                    (SELECT count(*) FROM dispatches d WHERE d.order_id = o.id AND d.status NOT IN ('CANCELLED', 'SETTLED'))::int AS unfinished,
                    (SELECT count(*) FROM offers f WHERE f.order_id = o.id AND f.status = 'PENDING')::int AS pending
             FROM orders o`,
            [now()],
          );
          for (const row of rows) {
            const at = `${round}판 ${step}단계 ${JSON.stringify(row)}`;
            if (row.status !== "CANCELLED") expect(row.seats, at).toBe(row.live); // 자리 수 = 살아 있는 배차 수
            if (row.status === "OPEN") expect(row.remaining, at).toBeGreaterThan(0); // 빈자리가 없으면 모집하지 않는다
            else expect(row.pending, at).toBe(0); // 마감된 주문에 남은 제안이 없다
            if (row.status === "CLOSED" && row.close_reason === "FULL" && row.upcoming) expect(row.remaining, at).toBe(0); // 시작 전에 생긴 빈자리는 다시 모집한다
            if (["DONE", "CANCELLED"].includes(row.status)) expect(row.unfinished, at).toBe(0);
            if (row.status === "CLOSED") expect(row.unfinished, at).toBeGreaterThan(0); // 끝난 주문이 마감 상태로 남지 않는다
          }
          // 대신한 배차는 같은 주문의 취소된 배차이고, 한 번씩만 대신한다.
          expect(
            await db.query(
              `SELECT d.id FROM dispatches d LEFT JOIN dispatches r ON r.id = d.replaces_id AND r.order_id = d.order_id AND r.status = 'CANCELLED'
               WHERE d.replaces_id IS NOT NULL AND r.id IS NULL
               UNION ALL SELECT replaces_id FROM dispatches WHERE replaces_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1`,
            ),
          ).toEqual([]);
          // 정산 확정된 배차마다 정산이 1건 있고, 나머지에는 없다.
          expect(await db.query("SELECT d.id FROM dispatches d LEFT JOIN settlements s ON s.dispatch_id = d.id GROUP BY d.id HAVING count(s.id) <> (d.status = 'SETTLED')::int")).toEqual([]);
        }
      }
      const everything = [...Object.values(STEPS).flat().map(([action]) => action), "offer.accept", "offer.decline", "order.cancel", "order.close", "order.create", "order.reassign", "vehicle.startBreak", "vehicle.endBreak"];
      expect([...done].sort()).toEqual([...new Set(everything)].sort());
    });
  });
}
