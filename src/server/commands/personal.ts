import { isAllowed, type Actor } from "@/domain/actor";
import { PERMISSIONS } from "@/domain/permissions";
import { now } from "../clock";
import { CommandError } from "./error";
import type { Context } from "./perform";

/** 휴무를 켜고 끈다. 새 제안만 막으며, 이미 받은 제안과 확정된 배차는 그대로다. 차량만 잠그고 주문은 잠그지 않는다. */
export async function setBreak({ tx, emit }: Context, actor: Actor, onBreak: boolean): Promise<void> {
  if (!isAllowed(PERMISSIONS["vehicle.break"], actor, { driverId: actor.id })) throw new CommandError("FORBIDDEN", "휴무를 설정할 권한이 없습니다.");
  const [vehicle] = await tx.query<{ id: string }>("UPDATE vehicles SET on_break = $2 WHERE driver_id = $1 AND on_break <> $2 RETURNING id", [actor.id, onBreak]);
  if (vehicle) await emit({ entity: "vehicle", entityId: vehicle.id, action: onBreak ? "vehicle.startBreak" : "vehicle.endBreak", actor });
}

/** 화면에 보인 것까지만 읽음으로 바꾼다. 그 사이에 온 알림은 읽지 않은 채로 둔다. */
export async function readNotices({ tx }: Context, actor: Actor, upTo: number): Promise<void> {
  await tx.query("UPDATE notifications SET read_at = $3 WHERE user_id = $1 AND id <= $2 AND read_at IS NULL", [actor.id, upTo, now()]);
}
