import { SYSTEM, type Actor } from "@/domain/actor";
import { TONNAGES, WASTE_TYPES } from "@/domain/catalog";
import { SLOTS, slotTimes, type Slot } from "@/domain/schedule";
import { refusal, type Action } from "@/domain/transitions";
import { now } from "../clock";
import { CommandError } from "./error";
import { closeOffers, sendOffers } from "./offers";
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
  await sendOffers(context, id);
  return id;
}

/** 시스템이 하는 주문 처리. 전이표가 허용할 때만 하고, 했는지를 돌려준다. */
async function advance(context: Context, action: Extract<Action, "order.reopen" | "order.expire" | "order.finish">, id: number): Promise<boolean> {
  const { status, facts } = await lockAndLoad(context.tx, "order", id);
  if (refusal(action, SYSTEM, status, facts)) return false;
  await transition(context, { action, actor: SYSTEM, id });
  return true;
}

/** 취소되지 않은 배차가 모두 정산까지 끝났으면 주문을 종료한다. */
export const finishIfDone = (context: Context, id: number) => advance(context, "order.finish", id);

/** 정원이 차서 마감된 주문에 빈자리가 생기면 다시 모집한다. */
export const reopenIfVacant = (context: Context, id: number) => advance(context, "order.reopen", id);

/** 운행 시작 시각이 지난 주문의 모집을 마감한다. */
export async function expireIfStarted(context: Context, id: number): Promise<void> {
  if (await advance(context, "order.expire", id)) await afterClose(context, id);
}

/** 남은 제안을 마감한다. 확정된 배차가 하나도 없으면 주문도 끝난다. */
async function afterClose(context: Context, id: number): Promise<void> {
  await closeOffers(context, id);
  await finishIfDone(context, id);
}

/** 빈자리를 포기하고 모집을 마감한다. 이후 배차가 취소돼도 다시 열지 않는다. */
export async function closeOrder(context: Context, actor: Actor, id: number): Promise<void> {
  await transition(context, { action: "order.close", actor, id });
  await afterClose(context, id);
}

/** 주문을 취소한다. 확정된 배차도 함께 취소하고 다시 배정하지 않는다. */
export async function cancelOrder(context: Context, actor: Actor, id: number, reason: string | null): Promise<void> {
  await transition(context, { action: "order.cancel", actor, id, reason });
  await closeOffers(context, id);
  const confirmed = await context.tx.query<{ id: number }>("SELECT id FROM dispatches WHERE order_id = $1 AND status = 'CONFIRMED' ORDER BY id", [id]);
  for (const dispatch of confirmed) await transition(context, { action: "dispatch.cancelWithOrder", actor: SYSTEM, id: dispatch.id });
}
