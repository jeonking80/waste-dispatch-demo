import type { Actor } from "@/domain/actor";
import type { WasteType, Zone } from "@/domain/catalog";
import type { Slot } from "@/domain/schedule";
import type { Status } from "@/domain/status";
import type { Action } from "@/domain/transitions";
import type { Queryable } from "./db/types";
import { visibleDispatches, visibleHistory, visibleOrders, visibleSettlements } from "./visibility";

// 화면이 쓰는 조회. 모두 볼 수 있는 것만 돌려준다.

export interface Job {
  orderId: number;
  shipper: string;
  loading: string;
  unloading: string;
  zone: Zone;
  wasteType: WasteType;
  tonnage: number;
  slot: Slot;
  startsAt: Date;
  fare: number;
}

const JOB = `o.id AS "orderId", g.name AS shipper, ls.name AS loading, us.name AS unloading, ls.zone, o.waste_type AS "wasteType",
  o.tonnage, o.slot, o.starts_at AS "startsAt", o.fare`;
const JOB_FROM = `orders o JOIN organizations g ON g.id = o.shipper_org_id
  JOIN sites ls ON ls.id = o.loading_site_id JOIN sites us ON us.id = o.unloading_site_id`;

export interface OrderSummary extends Job {
  status: Status<"order">;
  required: number;
  remaining: number;
}

const ORDER = `${JOB}, o.status, o.required_count AS required, o.remaining_count AS remaining`;

export function listOrders(db: Queryable, actor: Actor): Promise<OrderSummary[]> {
  const { sql, key } = visibleOrders(actor);
  return db.query(`SELECT ${ORDER} FROM ${JOB_FROM} WHERE ${sql} ORDER BY o.starts_at DESC, o.id DESC`, [key]);
}

export async function findOrder(db: Queryable, actor: Actor, id: number): Promise<OrderSummary | null> {
  const { sql, key } = visibleOrders(actor);
  const [row] = await db.query<OrderSummary>(`SELECT ${ORDER} FROM ${JOB_FROM} WHERE ${sql} AND o.id = $2`, [key, id]);
  return row ?? null;
}

export interface DispatchSummary extends Job {
  id: number;
  status: Status<"dispatch">;
  driver: string;
  vehicle: string;
  payee: string;
}

/** 주문을 주면 그 주문의 배차만 돌려준다. */
export function listDispatches(db: Queryable, actor: Actor, orderId: number | null = null): Promise<DispatchSummary[]> {
  const { sql, key } = visibleDispatches(actor);
  return db.query(
    `SELECT ${JOB}, d.id, d.status, u.name AS driver, d.vehicle_id AS vehicle, coalesce(p.name, u.name) AS payee
     FROM ${JOB_FROM} JOIN dispatches d ON d.order_id = o.id JOIN users u ON u.id = d.driver_id
       LEFT JOIN organizations p ON p.id = d.payee_org_id
     WHERE ${sql} AND ($2::int IS NULL OR o.id = $2) ORDER BY o.starts_at, d.id`,
    [key, orderId],
  );
}

export interface OfferSummary extends Job {
  id: number;
  status: Status<"offer">;
}

/** 기사 본인이 받은 제안 */
export function listOffers(db: Queryable, driverId: string, orderId: number | null = null): Promise<OfferSummary[]> {
  return db.query(
    `SELECT ${JOB}, f.id, f.status FROM ${JOB_FROM} JOIN offers f ON f.order_id = o.id
     WHERE f.driver_id = $1 AND ($2::int IS NULL OR o.id = $2) ORDER BY o.starts_at, f.id`,
    [driverId, orderId],
  );
}

export interface SettlementSummary {
  id: number;
  orderId: number;
  status: Status<"settlement">;
  payer: string;
  payee: string;
  driver: string;
  startsAt: Date;
  slot: Slot;
  dueOn: string;
  total: number;
  paid: number;
}

export function listSettlements(db: Queryable, actor: Actor, id: number | null = null): Promise<SettlementSummary[]> {
  const { sql, key } = visibleSettlements(actor);
  return db.query(
    `SELECT s.id, d.order_id AS "orderId", s.status, g.name AS payer, coalesce(p.name, u.name) AS payee, u.name AS driver,
            o.starts_at AS "startsAt", o.slot, s.due_on::text AS "dueOn",
            (SELECT coalesce(sum(amount), 0)::bigint FROM ledger_entries l WHERE l.settlement_id = s.id) AS total,
            (SELECT coalesce(sum(amount), 0)::bigint FROM payments m WHERE m.settlement_id = s.id AND m.voided_at IS NULL) AS paid
     FROM settlements s JOIN dispatches d ON d.id = s.dispatch_id JOIN orders o ON o.id = d.order_id
       JOIN organizations g ON g.id = s.payer_org_id JOIN users u ON u.id = d.driver_id LEFT JOIN organizations p ON p.id = s.payee_org_id
     WHERE ${sql} AND ($2::int IS NULL OR s.id = $2) ORDER BY s.due_on, s.id`,
    [key, id],
  );
}

export interface Payment {
  id: number;
  amount: number;
  paidOn: string;
  account: string;
}

/** 정산을 볼 수 있는지 먼저 확인한 뒤에 부른다. */
export function listPayments(db: Queryable, settlementId: number): Promise<Payment[]> {
  return db.query(
    `SELECT m.id, m.amount, m.paid_on::text AS "paidOn", a.label AS account
     FROM payments m JOIN payout_accounts a ON a.id = m.account_id WHERE m.settlement_id = $1 AND m.voided_at IS NULL ORDER BY m.id`,
    [settlementId],
  );
}

export interface HistoryEntry {
  id: number;
  action: Action;
  to: Status | null;
  actor: string | null;
  reason: string | null;
  at: Date;
}

/** 주문의 진행 기록. 제안이 마감된 기록은 기사 수만큼 생기므로 뺀다. */
export function listHistory(db: Queryable, actor: Actor, orderId: number): Promise<HistoryEntry[]> {
  const { sql, key } = visibleHistory(actor);
  return db.query(
    `SELECT e.id, e.action, e.to_status AS "to", u.name AS actor, e.reason, e.created_at AS at
     FROM events e LEFT JOIN users u ON u.id = e.actor_id WHERE ${sql} AND e.order_id = $2 AND e.action <> 'offer.close' ORDER BY e.id`,
    [key, orderId],
  );
}

export interface Site {
  id: string;
  name: string;
  zone: Zone;
}

export const listLoadingSites = (db: Queryable, orgId: string | null): Promise<Site[]> =>
  db.query("SELECT id, name, zone FROM sites WHERE kind = 'LOADING' AND org_id = $1 ORDER BY id", [orgId]);

export const listUnloadingSites = (db: Queryable): Promise<Site[]> => db.query("SELECT id, name, zone FROM sites WHERE kind = 'UNLOADING' ORDER BY id");
