import { noticeOf } from "@/domain/activity";
import type { Actor } from "@/domain/actor";
import type { Status } from "@/domain/status";
import type { Action, Facts } from "@/domain/transitions";
import { now } from "./clock";
import type { Queryable } from "./db/types";

export const addNotice = (tx: Queryable, userId: string, orderId: number | null, message: string) =>
  tx.query("INSERT INTO notifications (user_id, order_id, message, created_at) VALUES ($1, $2, $3, $4)", [userId, orderId, message, now()]);

export async function noticeShippers(tx: Queryable, orgId: string, orderId: number, message: string): Promise<void> {
  const users = await tx.query<{ id: string }>("SELECT id FROM users WHERE role = 'shipper' AND org_id = $1 ORDER BY id", [orgId]);
  for (const { id } of users) await addNotice(tx, id, orderId, message);
}

/** 상태가 바뀐 것을 상대에게 알린다. 본인이 한 일은 알리지 않는다. */
export async function notify(tx: Queryable, action: Action, to: Status, actor: Actor, orderId: number, facts: Omit<Facts, "now">): Promise<void> {
  const { shipper, driver } = noticeOf(action, to);
  if (shipper && actor.role !== "shipper") await noticeShippers(tx, facts.shipperOrgId!, orderId, shipper);
  // 지급은 받는 사람에게만 알린다. 소속 업체가 받는 지급은 기사에게 알리지 않는다.
  const driverId = facts.payee ? facts.payee.userId : facts.driverId;
  if (driver && driverId && actor.id !== driverId) await addNotice(tx, driverId, orderId, driver);
}
