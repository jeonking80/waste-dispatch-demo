import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import type { Scope } from "@/domain/accounts";
import type { Actor } from "@/domain/actor";
import type { CommandName } from "@/domain/activity";
import { setClock } from "@/server/clock";
import { COMMANDS } from "@/server/commands/catalog";
import { perform } from "@/server/commands/perform";
import { migrate } from "@/server/db/migrate";
import { resetDb, seedIfEmpty } from "@/server/db/reset";
import type { Db } from "@/server/db/types";
import { listOffers, listSettlements } from "@/server/queries";

export const shipper = (x: "a" | "b" | "c"): Actor => ({ role: "shipper", id: `shipper-${x}`, orgId: `shipper-${x}`, approved: true });
export const driver = (no: string, orgId: string | null = null, approved = true): Actor => ({ role: "driver", id: `driver-${no}`, orgId, approved });
export const ADMIN: Actor = { role: "admin", id: "admin-01", orgId: null, approved: true };

export const ORDER = { loadingSiteId: "loading-01", unloadingSiteId: "unloading-01", wasteType: "CONCRETE", tonnage: 15, date: "2026-12-25", slot: 1, fare: 250_000, count: 1 };

/** 하차지에 도착했고 증빙이 모두 있는 보고 */
export const NORMAL = { location: "ARRIVED", evidence: ["PHOTO", "TICKET"] };
/** 시험이 시작하는 시각과, 주문(1번 시간대)의 운행 시작 시각 */
export const MORNING = new Date("2026-12-24T09:00:00+09:00");
export const START = new Date("2026-12-25T08:00:00+09:00");

/** 시험마다 처음 상태로 되돌리는 DB와, 화면이 하는 일을 대신 부르는 함수들. describe 안에서 한 번 부른다. */
export function flowSetup(open: () => Promise<Db>) {
  const db = {} as Db;
  beforeAll(async () => {
    Object.assign(db, await open());
    await migrate(db);
    await seedIfEmpty(db);
  });
  afterAll(() => db.close?.());
  beforeEach(async () => {
    setClock(MORNING);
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
  const state = async (id: number) =>
    (await db.query<{ status: string; close_reason: string | null; remaining_count: number }>("SELECT status, close_reason, remaining_count FROM orders WHERE id = $1", [id]))[0]!;
  const pending = async (id: number) =>
    (await db.query<{ no: string }>("SELECT right(driver_id, 2) AS no FROM offers WHERE order_id = $1 AND status = 'PENDING' ORDER BY 1", [id])).map((r) => r.no);
  const running = async (who: Actor, orderId: number) => {
    const id = await accept(who, orderId);
    await send(who, "dispatch.start", { id });
    return id;
  };
  const statusOf = async (id: number) => (await db.query<{ status: string }>("SELECT status FROM dispatches WHERE id = $1", [id]))[0]!.status;
  /** 정산 확정까지 마친 정산 1건을 만든다. until이 VERIFIED면 확정하지 않고 배차 번호를 돌려준다. */
  const settled = async (who: Actor, until: "VERIFIED" | "SETTLED" = "SETTLED") => {
    const id = await running(who, await order());
    await send(who, "dispatch.report", { id, ...NORMAL });
    await send(shipper("a"), "dispatch.confirm", { id });
    return until === "VERIFIED" ? id : ((await send(ADMIN, "dispatch.settle", { id })) as number);
  };
  const settlementOf = async (id: number) => (await listSettlements(db, ADMIN, id))[0]!;
  const pay = (id: number, amount: number) => send(shipper("a"), "settlement.pay", { id, amount });
  const dispute = (who: Actor, id: number, reason = "WRONG_AMOUNT") => send(who, "settlement.dispute", { id, reason });
  const resolve = (id: number, reason: string, detail = {}) => send(ADMIN, "settlement.resolve", { id, reason, ...detail });
  const noticesOf = async (who: Actor) =>
    (await db.query<{ message: string }>("SELECT message FROM notifications WHERE user_id = $1 ORDER BY id", [who.id])).map((n) => n.message);
  return { db, send, order, offerOf, accept, offered, statuses, state, pending, running, statusOf, settled, settlementOf, pay, dispute, resolve, noticesOf };
}
