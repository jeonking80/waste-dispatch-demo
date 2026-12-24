import type { Actor } from "@/domain/actor";
import { SYSTEM } from "@/domain/actor";
import { TONNAGES, WASTE_TYPES, ZONES, adjacentZones, type WasteType, type Zone } from "@/domain/catalog";
import { SLOTS, slotTimes, type Slot } from "@/domain/schedule";
import type { Status } from "@/domain/status";
import { refusal, type Action } from "@/domain/transitions";
import { now } from "../clock";
import type { Queryable } from "../db/types";
import { CommandError } from "./error";
import type { Context } from "./perform";
import { create, lockAndLoad, transition } from "./transition";

export const MAX_COUNT = 10;
export const MAX_FARE = 10_000_000;

export interface OrderInput {
  loadingSiteId: string;
  unloadingSiteId: string;
  wasteType: string;
  tonnage: number;
  date: string;
  slot: number;
  fare: number;
  count: number;
}

const within = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;

/** 달력에 있는 날짜만 받는다. 2월 30일 같은 값은 다른 날로 바뀌지 않게 거부한다. */
function isDate(value: string): boolean {
  if (!/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** 주문을 등록하고 조건에 맞는 기사에게 제안을 보낸다. */
export async function createOrder(context: Context, actor: Actor, input: OrderInput): Promise<number> {
  const { tx } = context;
  const { wasteType, tonnage, date, slot, fare, count } = input;
  const invalid = (message: string) => new CommandError("INVALID", message);
  if (!Object.hasOwn(WASTE_TYPES, wasteType)) throw invalid("폐기물 종류를 골라 주세요.");
  if (!(TONNAGES as readonly number[]).includes(tonnage)) throw invalid("톤수를 골라 주세요.");
  if (!isDate(date) || !Object.hasOwn(SLOTS, slot)) throw invalid("운행 날짜와 시간대를 골라 주세요.");
  if (!within(count, MAX_COUNT)) throw invalid(`필요 대수는 1대에서 ${MAX_COUNT}대까지 입력해 주세요.`);
  if (!within(fare, MAX_FARE)) throw invalid(`운송료는 1원에서 ${MAX_FARE.toLocaleString("ko-KR")}원까지 입력해 주세요.`);

  const [loading] = await tx.query<{ org_id: string }>("SELECT org_id FROM sites WHERE id = $1 AND kind = 'LOADING'", [input.loadingSiteId]);
  const [unloading] = await tx.query("SELECT 1 FROM sites WHERE id = $1 AND kind = 'UNLOADING'", [input.unloadingSiteId]);
  if (!loading || !unloading) throw invalid("상차지와 하차지를 골라 주세요.");

  const { startsAt, endsAt } = slotTimes(date, slot as Slot);
  const id = await create(context, {
    action: "order.create",
    actor,
    facts: { shipperOrgId: loading.org_id, startsAt }, // 주문은 상차 현장의 업체 것이다.
    insert: async (status) => {
      const [row] = await tx.query<{ id: number }>(
        `INSERT INTO orders (shipper_org_id, loading_site_id, unloading_site_id, waste_type, tonnage, slot, starts_at, ends_at,
                             fare, required_count, remaining_count, source, status, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13, $14) RETURNING id`,
        [
          loading.org_id, input.loadingSiteId, input.unloadingSiteId, wasteType, tonnage, slot, startsAt, endsAt,
          fare, count, actor.role === "admin" ? "PHONE" : "DIRECT", status, actor.id, now(),
        ],
      );
      return { id: row!.id, orderId: row!.id };
    },
  });
  await sendOffers(tx, id);
  return id;
}

interface OrderRow {
  id: number;
  zone: Zone;
  tonnage: number;
  waste_type: WasteType;
  starts_at: Date;
  ends_at: Date;
  remaining_count: number;
}

/** 조건에 맞고, 이 주문의 제안을 받은 적이 없는 기사 */
async function candidates(tx: Queryable, order: OrderRow, zones: readonly Zone[]): Promise<string[]> {
  const rows = await tx.query<{ id: string }>(
    `SELECT u.id FROM users u JOIN vehicles v ON v.driver_id = u.id
     WHERE u.role = 'driver' AND u.approval = 'APPROVED' AND NOT v.on_break
       AND v.zones && $1 AND v.tonnage = $2 AND $3 = ANY (v.waste_types)
       AND NOT EXISTS (SELECT 1 FROM offers f WHERE f.order_id = $4 AND f.driver_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM dispatches d WHERE d.vehicle_id = v.id AND d.status IN ('CONFIRMED', 'IN_PROGRESS')
                         AND d.during && tstzrange($5, $6))
     ORDER BY u.id`,
    [zones, order.tonnage, order.waste_type, order.id, order.starts_at, order.ends_at],
  );
  return rows.map((r) => r.id);
}

/** 같은 권역의 기사가 남은 대수보다 적으면 인접 권역까지 넓혀 제안한다. */
async function sendOffers(tx: Queryable, orderId: number): Promise<void> {
  const [order] = await tx.query<OrderRow>(
    `SELECT o.id, s.zone, o.tonnage, o.waste_type, o.starts_at, o.ends_at, o.remaining_count
     FROM orders o JOIN sites s ON s.id = o.loading_site_id WHERE o.id = $1`,
    [orderId],
  );
  const { zone, remaining_count: remaining } = order!;
  let drivers = await candidates(tx, order!, ZONES.filter((z) => z === zone));
  if (drivers.length < remaining) drivers = await candidates(tx, order!, [zone, ...adjacentZones(zone)]);
  for (const driver of drivers) {
    await tx.query(
      `INSERT INTO offers (order_id, driver_id, round, status, created_at)
       VALUES ($1, $2, (SELECT coalesce(max(round), 0) + 1 FROM offers WHERE order_id = $1 AND driver_id = $2), 'PENDING', $3)`,
      [orderId, driver, now()],
    );
  }
}

/** 제안을 수락해 배차를 확정한다. 자리 차감, 배차 생성, 기록을 한 번에 처리하고 하나라도 실패하면 모두 되돌린다. */
export async function acceptOffer(context: Context, actor: Actor, offerId: number): Promise<number> {
  const { tx } = context;
  const { orderId } = await transition(context, { action: "offer.accept", actor, id: offerId });
  const [order] = await tx.query<{ remaining_count: number }>(
    "UPDATE orders SET remaining_count = remaining_count - 1 WHERE id = $1 RETURNING remaining_count",
    [orderId],
  );
  // 주문이 달라도 같은 차량의 확정은 차례로 처리한다. 겹침 제약만으로는 동시에 저장할 때 서로 기다리다 교착이 날 수 있다.
  await tx.query("SELECT 1 FROM vehicles WHERE driver_id = $1 FOR UPDATE", [actor.id]);
  const initial: Status<"dispatch"> = "CONFIRMED";
  const [dispatch] = await tx.query<{ id: number }>(
    `INSERT INTO dispatches (order_id, offer_id, driver_id, vehicle_id, during, fare, tonnage, waste_type, payee_org_id, status, created_at)
     SELECT o.id, $2, u.id, v.id, tstzrange(o.starts_at, o.ends_at), o.fare, o.tonnage, o.waste_type, u.org_id, $4, $5
     FROM orders o, users u JOIN vehicles v ON v.driver_id = u.id WHERE o.id = $1 AND u.id = $3 RETURNING id`,
    [orderId, offerId, actor.id, initial, now()],
  );
  if (order!.remaining_count === 0) {
    await transition(context, { action: "order.fill", actor: SYSTEM, id: orderId });
    await closeOffers(context, orderId);
  }
  return dispatch!.id;
}

async function closeOffers(context: Context, orderId: number): Promise<void> {
  const pending = await context.tx.query<{ id: number }>("SELECT id FROM offers WHERE order_id = $1 AND status = 'PENDING' ORDER BY id", [orderId]);
  for (const { id } of pending) await transition(context, { action: "offer.close", actor: SYSTEM, id });
}

/** 모든 배차가 끝났으면 주문을 종료한다. */
export async function finishIfDone(context: Context, orderId: number): Promise<void> {
  const action: Action = "order.finish";
  const { status, facts } = await lockAndLoad(context.tx, "order", orderId);
  if (!refusal(action, SYSTEM, status, facts)) await transition(context, { action, actor: SYSTEM, id: orderId });
}
