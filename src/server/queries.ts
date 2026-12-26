import type { Actor } from "@/domain/actor";
import type { WasteType, Zone } from "@/domain/catalog";
import type { Evidence, ReportLocation } from "@/domain/report";
import { kstDate, type Slot } from "@/domain/schedule";
import type { Status } from "@/domain/status";
import type { Activity } from "@/domain/activity";
import type { Action } from "@/domain/transitions";
import { now } from "./clock";
import type { Queryable } from "./db/types";
import { OVERLAPS } from "./matching";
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
  source: "DIRECT" | "PHONE";
  /** 배차 지연: 빈자리가 있는데, 답을 기다리는 제안 가운데 지금 수락할 수 있는 것이 없다. */
  delayed: boolean;
}

// 제안을 받은 기사가 같은 시간의 다른 주문을 맡으면 그 제안은 남아 있어도 수락할 수 없다.
const DELAYED = `o.status = 'OPEN' AND o.remaining_count > 0 AND NOT EXISTS (
  SELECT 1 FROM offers f JOIN users u ON u.id = f.driver_id AND u.approval = 'APPROVED'
  WHERE f.order_id = o.id AND f.status = 'PENDING' AND NOT EXISTS (SELECT 1 FROM dispatches d WHERE d.driver_id = f.driver_id AND ${OVERLAPS}))`;
const ORDER = `${JOB}, o.status, o.required_count AS required, o.remaining_count AS remaining, o.source,
  ${DELAYED} AS delayed`;

export function listOrders(db: Queryable, actor: Actor): Promise<OrderSummary[]> {
  const { sql, key } = visibleOrders(actor);
  return db.query(`SELECT ${ORDER} FROM ${JOB_FROM} WHERE ${sql} ORDER BY o.starts_at DESC, o.id DESC`, [key]);
}

export async function findOrder(db: Queryable, actor: Actor, id: number): Promise<OrderSummary | null> {
  const { sql, key } = visibleOrders(actor);
  const [row] = await db.query<OrderSummary>(`SELECT ${ORDER} FROM ${JOB_FROM} WHERE ${sql} AND o.id = $2`, [key, id]);
  return row ?? null;
}

/** 이 날짜에 운행하는 주문이 있는지. 샘플 날짜가 지났는지 알려 줄 때 쓴다. */
export async function hasOrdersOn(db: Queryable, date: string): Promise<boolean> {
  return (await db.query("SELECT 1 FROM orders WHERE (starts_at AT TIME ZONE 'Asia/Seoul')::date = $1::date LIMIT 1", [date])).length > 0;
}

export interface DispatchSummary extends Job {
  id: number;
  status: Status<"dispatch">;
  driver: string;
  vehicle: string;
  offerId: number;
  /** 이 배차가 대신한 배차의 기사 */
  replaced: string | null;
  payee: string;
  /** 마지막 행동과 그 사유. 확인이 필요한 이유나 취소된 이유를 보여 줄 때 쓴다. */
  lastAction: Action | null;
  lastReason: string | null;
  /** 완료를 확인하면 생기는 정산. 그 전에는 없다. */
  settlementId: number | null;
  settlementStatus: Status<"settlement"> | null;
}

/** 주문을 주면 그 주문의 배차만 돌려준다. */
export function listDispatches(db: Queryable, actor: Actor, orderId: number | null = null): Promise<DispatchSummary[]> {
  const { sql, key } = visibleDispatches(actor);
  return db.query(
    `SELECT ${JOB}, d.id, d.status, u.name AS driver, d.vehicle_id AS vehicle, d.offer_id AS "offerId", coalesce(p.name, u.name) AS payee,
       (SELECT ru.name FROM dispatches r JOIN users ru ON ru.id = r.driver_id WHERE r.id = d.replaces_id) AS replaced,
       e.action AS "lastAction", e.reason AS "lastReason",
       s.id AS "settlementId", s.status AS "settlementStatus"
     FROM ${JOB_FROM} JOIN dispatches d ON d.order_id = o.id JOIN users u ON u.id = d.driver_id
       LEFT JOIN LATERAL (SELECT action, reason FROM events WHERE order_id = o.id AND entity = 'dispatch' AND entity_id = d.id::text ORDER BY id DESC LIMIT 1) e ON true
       LEFT JOIN organizations p ON p.id = d.payee_org_id
       LEFT JOIN settlements s ON s.dispatch_id = d.id
     WHERE ${sql} AND ($2::int IS NULL OR o.id = $2) ORDER BY o.starts_at, d.id`,
    [key, orderId],
  );
}

export interface ReportSummary {
  dispatchId: number;
  round: number;
  location: ReportLocation;
  distance: number | null;
  evidence: Evidence[];
  normal: boolean;
  at: Date;
}

/** 완료 보고. 다시 보고하면 차수가 늘고 이전 보고도 남는다. 주문을 주면 그 주문의 보고만 돌려준다. */
export function listReports(db: Queryable, actor: Actor, orderId: number | null = null): Promise<ReportSummary[]> {
  const { sql, key } = visibleDispatches(actor);
  return db.query(
    `SELECT r.dispatch_id AS "dispatchId", r.round, r.location, r.distance_m AS distance, r.evidence, r.verdict = 'NORMAL' AS normal, r.created_at AS at
     FROM completion_reports r JOIN dispatches d ON d.id = r.dispatch_id JOIN orders o ON o.id = d.order_id
     WHERE ${sql} AND ($2::int IS NULL OR o.id = $2) ORDER BY r.dispatch_id, r.round`,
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
  /** 지금 지급하면 들어갈 계좌 */
  account: string | null;
  accountChanged: boolean;
  /** 연체: 지급 예정일이 지났는데 잔액이 남았다 */
  overdue: boolean;
  /** 처리 중인 이의 */
  disputedBy: string | null;
  disputeReason: string | null;
}

/** $n은 오늘 날짜 */
const overdueOn = (n: number) => `s.status IN ('UNPAID', 'PARTIAL') AND s.due_on < $${n}::date`;

export function listSettlements(db: Queryable, actor: Actor, id: number | null = null): Promise<SettlementSummary[]> {
  const { sql, key } = visibleSettlements(actor);
  return db.query(
    `SELECT s.id, d.order_id AS "orderId", s.status, g.name AS payer, coalesce(p.name, u.name) AS payee, u.name AS driver,
            o.starts_at AS "startsAt", o.slot, s.due_on::text AS "dueOn",
            (SELECT coalesce(sum(amount), 0)::bigint FROM ledger_entries l WHERE l.settlement_id = s.id) AS total,
            (SELECT coalesce(sum(amount), 0)::bigint FROM payments m WHERE m.settlement_id = s.id AND m.voided_at IS NULL) AS paid,
            (SELECT label FROM payout_accounts a WHERE a.status = 'ACTIVE' AND a.payee_user_id IS NOT DISTINCT FROM s.payee_user_id AND a.payee_org_id IS NOT DISTINCT FROM s.payee_org_id) AS account,
            s.account_changed AND s.status <> 'COMPLETED' AS "accountChanged", ${overdueOn(3)} AS overdue,
            b.name AS "disputedBy", s.dispute_reason AS "disputeReason"
     FROM settlements s JOIN dispatches d ON d.id = s.dispatch_id JOIN orders o ON o.id = d.order_id
       JOIN organizations g ON g.id = s.payer_org_id JOIN users u ON u.id = d.driver_id LEFT JOIN organizations p ON p.id = s.payee_org_id
       LEFT JOIN users b ON b.id = s.disputed_by
     WHERE ${sql} AND ($2::int IS NULL OR s.id = $2) ORDER BY s.due_on, s.id`,
    [key, id, kstDate(now())],
  );
}

export interface Payment {
  id: number;
  amount: number;
  paidOn: string;
  account: string;
  /** 취소한 지급이면 그 사유 */
  voidReason: string | null;
}

/** 정산을 볼 수 있는지 먼저 확인한 뒤에 부른다. */
export function listPayments(db: Queryable, settlementId: number): Promise<Payment[]> {
  return db.query(
    `SELECT m.id, m.amount, m.paid_on::text AS "paidOn", a.label AS account, m.void_reason AS "voidReason"
     FROM payments m JOIN payout_accounts a ON a.id = m.account_id WHERE m.settlement_id = $1 ORDER BY m.id`,
    [settlementId],
  );
}

export interface LedgerEntry {
  id: number;
  kind: "FARE" | "ADJUSTMENT";
  amount: number;
  reason: string | null;
  at: Date;
}

/** 정산을 볼 수 있는지 먼저 확인한 뒤에 부른다. */
export const listLedger = (db: Queryable, settlementId: number): Promise<LedgerEntry[]> =>
  db.query("SELECT id, kind, amount, reason, created_at AS at FROM ledger_entries WHERE settlement_id = $1 ORDER BY id", [settlementId]);

/** 받는 쪽이 쓰는 계좌와 심사 중인 계좌 */
export interface PayoutAccount {
  payeeId: string;
  payee: string;
  current: string | null;
  reviewId: number | null;
  review: string | null;
}

const PAYOUT_ACCOUNT = `SELECT p.id AS "payeeId", p.name AS payee, a.label AS current, r.id AS "reviewId", r.label AS review FROM`;

export async function findDriverAccount(db: Queryable, driverId: string): Promise<PayoutAccount> {
  const [row] = await db.query<PayoutAccount>(
    `${PAYOUT_ACCOUNT} users p LEFT JOIN payout_accounts a ON a.payee_user_id = p.id AND a.status = 'ACTIVE'
       LEFT JOIN payout_accounts r ON r.payee_user_id = p.id AND r.status = 'REVIEW' WHERE p.id = $1`,
    [driverId],
  );
  return row!;
}

/** 심사 중인 계좌. 관리자 화면에서만 쓴다. */
export const listAccountReviews = (db: Queryable): Promise<PayoutAccount[]> =>
  db.query(
    `${PAYOUT_ACCOUNT} users p JOIN payout_accounts r ON r.payee_user_id = p.id AND r.status = 'REVIEW'
       LEFT JOIN payout_accounts a ON a.payee_user_id = p.id AND a.status = 'ACTIVE' ORDER BY r.id`,
  );

/** 소속 업체의 계좌. 관리자 화면에서만 쓴다. */
export const listOrgAccounts = (db: Queryable): Promise<PayoutAccount[]> =>
  db.query(
    `${PAYOUT_ACCOUNT} organizations p LEFT JOIN payout_accounts a ON a.payee_org_id = p.id AND a.status = 'ACTIVE'
       LEFT JOIN payout_accounts r ON r.payee_org_id = p.id AND r.status = 'REVIEW' WHERE p.kind = 'CARRIER' ORDER BY p.id`,
  );

export interface Applicant extends Vehicle {
  driverId: string;
  driver: string;
  org: string | null;
}

/** 가입 심사를 기다리는 기사. 관리자 화면에서만 쓴다. */
export const listApplicants = (db: Queryable): Promise<Applicant[]> =>
  db.query(
    `SELECT u.id AS "driverId", u.name AS driver, g.name AS org, v.id, v.tonnage, v.waste_types AS "wasteTypes", v.zones, v.on_break AS "onBreak"
     FROM users u JOIN vehicles v ON v.driver_id = u.id LEFT JOIN organizations g ON g.id = u.org_id WHERE u.approval = 'PENDING' ORDER BY u.id`,
  );

export interface HistoryEntry {
  id: number;
  orderId: number | null;
  action: Activity;
  to: Status | null;
  actor: string | null;
  /** 한 사람과 주문만으로 알 수 없는 대상. 예: 심사한 기사, 제안이 마감된 기사 */
  target: string | null;
  reason: string | null;
  at: Date;
}

const HISTORY = `SELECT e.id, e.order_id AS "orderId", e.action, e.to_status AS "to", u.name AS actor, e.reason, e.created_at AS at,
    CASE e.entity WHEN 'member' THEN (SELECT name FROM users WHERE id = e.entity_id)
      WHEN 'account' THEN (SELECT label FROM payout_accounts WHERE id::text = e.entity_id)
      WHEN 'vehicle' THEN e.entity_id
      WHEN 'offer' THEN CASE e.action WHEN 'offer.close' THEN (SELECT d.name FROM offers f JOIN users d ON d.id = f.driver_id WHERE f.id::text = e.entity_id) END END AS target
  FROM events e LEFT JOIN users u ON u.id = e.actor_id`;

/** 주문의 진행 기록. 제안이 마감된 기록은 기사 수만큼 생기므로 뺀다. */
export function listHistory(db: Queryable, actor: Actor, orderId: number): Promise<HistoryEntry[]> {
  const { sql, key } = visibleHistory(actor);
  return db.query(`${HISTORY} WHERE ${sql} AND e.order_id = $2 AND e.action <> 'offer.close' ORDER BY e.id`, [key, orderId]);
}

export interface ActivityFilter {
  /** 대상 종류. 없으면 전부 */
  entities?: readonly string[];
  /** 이 번호보다 먼저 남은 기록만 */
  before?: number | null;
}

/** 활동 기록. 새것부터. 제안이 마감된 기록은 제안만 골라 볼 때 보여 준다. */
export function listActivity(db: Queryable, actor: Actor, limit: number, { entities, before = null }: ActivityFilter = {}): Promise<HistoryEntry[]> {
  const { sql, key } = visibleHistory(actor);
  return db.query(
    `${HISTORY} WHERE ${sql} AND CASE WHEN $3::text[] IS NULL THEN e.action <> 'offer.close' ELSE e.entity = ANY ($3) END
       AND ($4::bigint IS NULL OR e.id < $4) ORDER BY e.id DESC LIMIT $2`,
    [key, limit, entities ?? null, before],
  );
}

export interface OrderOffer {
  id: number;
  driver: string;
  round: number;
  status: Status<"offer">;
  reason: string | null;
}

/** 주문의 모든 제안. 관리자 화면에서만 쓴다. */
export const listOrderOffers = (db: Queryable, orderId: number): Promise<OrderOffer[]> =>
  db.query(
    `SELECT f.id, u.name AS driver, f.round, f.status, f.decline_reason AS reason
     FROM offers f JOIN users u ON u.id = f.driver_id WHERE f.order_id = $1 ORDER BY f.id`,
    [orderId],
  );

export interface Notice {
  id: number;
  orderId: number | null;
  message: string;
  at: Date;
  read: boolean;
}

export const listNotices = (db: Queryable, userId: string): Promise<Notice[]> =>
  db.query(
    `SELECT id, order_id AS "orderId", message, created_at AS at, read_at IS NOT NULL AS read
     FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 50`,
    [userId],
  );

export async function countUnread(db: Queryable, userId: string): Promise<number> {
  const [row] = await db.query<{ n: number }>("SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL", [userId]);
  return row!.n;
}

/** 관리자가 처리해야 하는 건수 */
export interface Pending {
  /** 배차 지연 */
  orders: number;
  /** 확인 필요 */
  reviews: number;
  /** 이의가 있거나 연체된 정산 */
  settlements: number;
  /** 회원과 계좌 심사 */
  members: number;
}

/** 관리자 메뉴에 붙이는 건수. 관리자 화면에서만 쓴다. */
export async function countPending(db: Queryable): Promise<Pending> {
  const [row] = await db.query<Pending>(
    `SELECT (SELECT count(*) FROM orders o WHERE ${DELAYED}) AS orders,
            (SELECT count(*) FROM dispatches WHERE status = 'NEEDS_REVIEW') AS reviews,
            (SELECT count(*) FROM settlements s WHERE s.disputed_by IS NOT NULL OR (${overdueOn(1)})) AS settlements,
            (SELECT count(*) FROM users WHERE approval = 'PENDING') + (SELECT count(*) FROM payout_accounts WHERE status = 'REVIEW' AND payee_user_id IS NOT NULL) AS members`,
    [kstDate(now())],
  );
  return row!;
}

export interface Vehicle {
  id: string;
  tonnage: number;
  wasteTypes: WasteType[];
  zones: Zone[];
  onBreak: boolean;
}

export async function findVehicle(db: Queryable, driverId: string): Promise<Vehicle | null> {
  const [row] = await db.query<Vehicle>(
    'SELECT id, tonnage, waste_types AS "wasteTypes", zones, on_break AS "onBreak" FROM vehicles WHERE driver_id = $1',
    [driverId],
  );
  return row ?? null;
}

export interface Site {
  id: string;
  name: string;
  zone: Zone;
}

export const listLoadingSites = (db: Queryable, orgId: string | null): Promise<Site[]> =>
  db.query("SELECT id, name, zone FROM sites WHERE kind = 'LOADING' AND org_id = $1 ORDER BY id", [orgId]);

/** 전화 대행 등록에서 고를 모든 상차 현장. 이름 앞에 업체를 붙인다. */
export const listAllLoadingSites = (db: Queryable): Promise<Site[]> =>
  db.query("SELECT s.id, g.name || ' · ' || s.name AS name, s.zone FROM sites s JOIN organizations g ON g.id = s.org_id WHERE s.kind = 'LOADING' ORDER BY s.id");

export const listUnloadingSites = (db: Queryable): Promise<Site[]> => db.query("SELECT id, name, zone FROM sites WHERE kind = 'UNLOADING' ORDER BY id");
