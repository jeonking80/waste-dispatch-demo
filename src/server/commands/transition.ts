import type { Actor } from "@/domain/actor";
import type { CloseReason, Entity, Status } from "@/domain/status";
import { reasonRefusal, refusal, ruleOf, type Action, type Facts } from "@/domain/transitions";
import { now } from "../clock";
import type { Queryable } from "../db/types";
import { CommandError } from "./error";
import type { Context } from "./perform";

const TABLES: Record<Entity, string> = { order: "orders", offer: "offers", dispatch: "dispatches", settlement: "settlements" };

const ORDER_ID: Record<Entity, string> = {
  order: "SELECT id AS order_id FROM orders WHERE id = $1",
  offer: "SELECT order_id FROM offers WHERE id = $1",
  dispatch: "SELECT order_id FROM dispatches WHERE id = $1",
  settlement: "SELECT d.order_id FROM settlements s JOIN dispatches d ON d.id = s.dispatch_id WHERE s.id = $1",
};

/** 주문의 모집 마감 사유는 행동에 따라 정해진다. */
const CLOSE_REASONS: Partial<Record<Action, CloseReason | null>> = {
  "order.fill": "FULL",
  "order.close": "MANUAL",
  "order.expire": "EXPIRED",
  "order.reopen": null,
};

export interface Current {
  orderId: number;
  status: Status;
  facts: Facts;
}

/**
 * 주문 1건에 딸린 제안, 배차, 정산은 모두 그 주문을 잠그고 바꾼다.
 * 잠그는 순서가 하나뿐이라 서로 기다리다 멈추지 않고, 잠근 뒤 읽으므로 늘 최신 상태로 판단한다.
 */
export async function lockAndLoad(tx: Queryable, entity: Entity, id: number): Promise<Current> {
  const [owner] = await tx.query<{ order_id: number }>(ORDER_ID[entity], [id]);
  if (!owner) throw new CommandError("NOT_FOUND", "찾을 수 없습니다.");
  const orderId = owner.order_id;
  await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [orderId]);

  const [order] = await tx.query<{
    status: Status<"order">;
    shipper_org_id: string;
    starts_at: Date;
    remaining_count: number;
    close_reason: CloseReason | null;
    dispatches: Status<"dispatch">[];
  }>(
    `SELECT status, shipper_org_id, starts_at, remaining_count, close_reason,
            ARRAY(SELECT d.status FROM dispatches d WHERE d.order_id = o.id) AS dispatches
     FROM orders o WHERE id = $1`,
    [orderId],
  );
  const facts: Facts = {
    now: now(),
    shipperOrgId: order!.shipper_org_id,
    startsAt: order!.starts_at,
    orderStatus: order!.status,
    remaining: order!.remaining_count,
    closeReason: order!.close_reason,
    dispatches: order!.dispatches,
  };
  if (entity === "order") return { orderId, status: order!.status, facts };

  if (entity === "settlement") {
    const [row] = await tx.query<{ status: Status; payee_user_id: string | null; payee_org_id: string | null; disputed: boolean }>(
      "SELECT status, payee_user_id, payee_org_id, disputed_at IS NOT NULL AS disputed FROM settlements WHERE id = $1",
      [id],
    );
    facts.payee = { userId: row!.payee_user_id, orgId: row!.payee_org_id };
    facts.disputed = row!.disputed;
    return { orderId, status: row!.status, facts };
  }
  const [row] = await tx.query<{ status: Status; driver_id: string }>(`SELECT status, driver_id FROM ${TABLES[entity]} WHERE id = $1`, [id]);
  facts.driverId = row!.driver_id;
  return { orderId, status: row!.status, facts };
}

interface Command {
  action: Action;
  actor: Actor;
  id: number;
  /**
   * 다음 상태가 둘 이상일 때만 준다. 주문을 잠그고 허용 여부를 확인한 뒤에 부르므로,
   * 지급 저장과 잔액 계산처럼 최신 값이 필요한 일은 이 안에서 한다.
   */
  decide?: (current: Current) => Status | Promise<Status>;
  reason?: string | null;
  /** 상태와 함께 바꿀 칸. 이름은 코드에서만 정한다. */
  set?: Record<string, unknown> & { status?: never; close_reason?: never };
}

/** 전이표에 있는 상태 변경 1건을 처리하고 기록한다. 허용하지 않으면 CommandError를 던진다. */
export async function transition({ tx, emit }: Context, command: Command): Promise<Current & { to: Status }> {
  const { action, actor, id, reason = null } = command;
  const { entity, to: targets, keepsStatus } = ruleOf(action);
  if (Boolean(command.decide) !== (targets.length > 1 && !keepsStatus)) throw new Error(`${action}에는 decide를 ${command.decide ? "줄 수 없습니다" : "줘야 합니다"}.`);

  const current = await lockAndLoad(tx, entity, id);
  const refused = refusal(action, actor, current.status, current.facts) ?? reasonRefusal(action, reason);
  if (refused) throw new CommandError(refused.code, refused.message, refused.code === "FORBIDDEN" ? null : current.status);

  const to = keepsStatus ? current.status : command.decide ? await command.decide(current) : targets[0]!;
  if (!targets.includes(to)) throw new Error(`${action}의 다음 상태가 잘못됐습니다: ${to}`);

  const columns: Record<string, unknown> = { ...command.set, status: to };
  if (action in CLOSE_REASONS) columns.close_reason = CLOSE_REASONS[action];
  const names = Object.keys(columns);
  await tx.query(`UPDATE ${TABLES[entity]} SET ${names.map((name, i) => `${name} = $${i + 2}`).join(", ")} WHERE id = $1`, [
    id,
    ...Object.values(columns),
  ]);
  await emit({ entity, entityId: id, orderId: current.orderId, action, actor, from: current.status, to, reason });
  return { ...current, to };
}
