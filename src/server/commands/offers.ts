import { NEW_OFFER_NOTICE } from "@/domain/activity";
import { SYSTEM, isAllowed, type Actor } from "@/domain/actor";
import { PERMISSIONS } from "@/domain/permissions";
import type { Status } from "@/domain/status";
import { vacancyProblem } from "@/domain/transitions";
import { now } from "../clock";
import type { Queryable } from "../db/types";
import { traceHeadline, traceLock, traceNote } from "../demo/trace";
import { findCandidates, listNominees } from "../matching";
import { addNotice } from "../notify";
import { CommandError } from "./error";
import type { Context } from "./perform";
import { lockAndLoad, transition } from "./transition";

async function sendOffer(tx: Queryable, orderId: number, driverId: string): Promise<void> {
  await tx.query(
    `INSERT INTO offers (order_id, driver_id, round, status, created_at)
     VALUES ($1, $2, (SELECT coalesce(max(round), 0) + 1 FROM offers WHERE order_id = $1 AND driver_id = $2), 'PENDING', $3)`,
    [orderId, driverId, now()],
  );
  await addNotice(tx, driverId, orderId, NEW_OFFER_NOTICE);
}

/** 조건에 맞는 기사 모두에게 제안하고, 제안한 수를 돌려준다. */
export async function sendOffers({ tx }: Context, orderId: number): Promise<number> {
  const drivers = await findCandidates(tx, orderId);
  for (const driver of drivers) await sendOffer(tx, orderId, driver);
  traceNote(`기사 ${drivers.length}명에게 제안`);
  return drivers.length;
}

/** 다시 제안한 것을 기록한다. 새로 제안받은 기사의 화면도 이 기록으로 갱신된다. */
const recordReassign = ({ emit }: Context, orderId: number, actor: Actor) =>
  emit({ entity: "order", entityId: orderId, orderId, action: "order.reassign", actor });

/** 빈자리가 있고 아직 채울 수 있으면 남은 기사에게 다시 제안한다. */
export async function reassign(context: Context, orderId: number): Promise<void> {
  const { facts } = await lockAndLoad(context.tx, "order", orderId);
  if (vacancyProblem(facts)) return;
  if (await sendOffers(context, orderId)) await recordReassign(context, orderId, SYSTEM);
}

/** 관리자가 기사를 지정해 제안한다. 그 기사가 수락해야 확정된다. */
export async function nominate(context: Context, actor: Actor, orderId: number, driverId: string): Promise<void> {
  if (!isAllowed(PERMISSIONS["order.reassign"], actor, {})) throw new CommandError("FORBIDDEN", "기사를 지정할 권한이 없습니다.");
  const { facts, status } = await lockAndLoad(context.tx, "order", orderId);
  const problem = vacancyProblem(facts);
  if (problem) throw new CommandError("BLOCKED", problem, status);
  const nominees = await listNominees(context.tx, orderId);
  if (!nominees.some((n) => n.id === driverId)) throw new CommandError("BLOCKED", "지금은 이 기사에게 제안할 수 없습니다. 목록을 다시 확인해 주세요.", status);
  await sendOffer(context.tx, orderId, driverId);
  await recordReassign(context, orderId, actor);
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
  traceLock("vehicles FOR UPDATE");
  const initial: Status<"dispatch"> = "CONFIRMED";
  // 취소된 배차가 있으면 먼저 만들어진 것부터 하나씩 대신한다.
  const [dispatch] = await tx.query<{ id: number }>(
    `INSERT INTO dispatches (order_id, offer_id, driver_id, vehicle_id, during, fare, tonnage, waste_type, payee_org_id, status, replaces_id, created_at)
     SELECT o.id, $2, u.id, v.id, tstzrange(o.starts_at, o.ends_at), o.fare, o.tonnage, o.waste_type, u.org_id, $4,
            (SELECT min(c.id) FROM dispatches c WHERE c.order_id = o.id AND c.status = 'CANCELLED'
               AND NOT EXISTS (SELECT 1 FROM dispatches r WHERE r.replaces_id = c.id)), $5
     FROM orders o, users u JOIN vehicles v ON v.driver_id = u.id WHERE o.id = $1 AND u.id = $3 RETURNING id`,
    [orderId, offerId, actor.id, initial, now()],
  );
  traceHeadline(`남은 대수 ${order!.remaining_count + 1}→${order!.remaining_count} · 배차 확정`);
  if (order!.remaining_count === 0) {
    await transition(context, { action: "order.fill", actor: SYSTEM, id: orderId });
    await closeOffers(context, orderId);
  }
  return dispatch!.id;
}

export async function declineOffer(context: Context, actor: Actor, id: number, reason: string | null): Promise<Status> {
  return (await transition(context, { action: "offer.decline", actor, id, reason, set: { decline_reason: reason } })).to;
}

/** 답을 기다리던 제안을 모두 마감한다. */
export async function closeOffers(context: Context, orderId: number): Promise<void> {
  const pending = await context.tx.query<{ id: number }>("SELECT id FROM offers WHERE order_id = $1 AND status = 'PENDING' ORDER BY id", [orderId]);
  for (const { id } of pending) await transition(context, { action: "offer.close", actor: SYSTEM, id });
}
