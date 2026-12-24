import type { Queryable } from "@/server/db/types";

const AT = "2026-12-20T00:00:00Z";
export const SLOT_08 = ["2099-01-05T08:00:00+09:00", "2099-01-05T10:00:00+09:00"] as const;
export const SLOT_10 = ["2099-01-05T10:00:00+09:00", "2099-01-05T12:00:00+09:00"] as const;

const insert = async (db: Queryable, table: string, values: Record<string, unknown>): Promise<number> => {
  const names = Object.keys(values);
  const [row] = await db.query<{ id: number }>(
    `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    Object.values(values),
  );
  return row!.id;
};

/** A건설의 1권역 15톤 주문. 필요한 값만 바꿔 쓴다. */
export const addOrder = (db: Queryable, values: Record<string, unknown> = {}) =>
  insert(db, "orders", {
    shipper_org_id: "shipper-a", loading_site_id: "loading-01", unloading_site_id: "unloading-01", waste_type: "CONCRETE", tonnage: 15,
    slot: 1, starts_at: SLOT_08[0], ends_at: SLOT_08[1], fare: 100_000, required_count: 1, remaining_count: 1, source: "DIRECT",
    status: "OPEN", created_by: "shipper-a", created_at: AT, ...values,
  });

export const addOffer = (db: Queryable, orderId: number, driverId: string, status = "PENDING") =>
  insert(db, "offers", { order_id: orderId, driver_id: driverId, round: 1, status, created_at: AT });

/** no번 기사의 배차. 주문과 제안을 따로 주지 않으면 새로 만든다. */
export async function addDispatch(db: Queryable, no: string, slot: readonly [string, string], status: string, orderId?: number): Promise<number> {
  const order = orderId ?? (await addOrder(db));
  const offer = await addOffer(db, order, `driver-${no}`, "ACCEPTED");
  return insert(db, "dispatches", {
    order_id: order, offer_id: offer, driver_id: `driver-${no}`, vehicle_id: `DEMO-${no}`, during: `[${slot[0]},${slot[1]})`,
    fare: 100_000, tonnage: 15, waste_type: "CONCRETE", status, created_at: AT,
  });
}

export const addSettlement = (db: Queryable, dispatchId: number, values: Record<string, unknown> = {}) =>
  insert(db, "settlements", {
    dispatch_id: dispatchId, payer_org_id: "shipper-a", payee_user_id: "driver-01", due_on: "2099-01-31", status: "UNPAID", created_at: AT, ...values,
  });

export const addLedger = (db: Queryable, settlementId: number, values: Record<string, unknown> = {}) =>
  insert(db, "ledger_entries", { settlement_id: settlementId, kind: "FARE", amount: 100_000, created_by: "admin-01", created_at: AT, ...values });

export const addPayment = (db: Queryable, settlementId: number, amount: number) =>
  insert(db, "payments", { settlement_id: settlementId, account_id: 1, amount, paid_on: "2099-01-10", created_by: "shipper-a", created_at: AT });
