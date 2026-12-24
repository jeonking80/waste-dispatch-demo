import { actorOf, scopeOf, type Account } from "@/domain/accounts";
import type { CommandName } from "@/domain/activity";
import { ACCOUNT_COLUMNS } from "../accounts";
import { COMMANDS } from "../commands/catalog";
import type { Context, Json } from "../commands/perform";

/** 데모 계정으로 화면의 버튼과 똑같은 명령을 실행한다. 권한과 상태 검사도 그대로 거친다. */
export async function act(context: Context, accountId: string, action: CommandName, body: Record<string, unknown> = {}): Promise<Json | void> {
  const [account] = await context.tx.query<Account>(`SELECT ${ACCOUNT_COLUMNS} FROM users u LEFT JOIN organizations o ON o.id = u.org_id WHERE u.id = $1`, [accountId]);
  const command = account && COMMANDS[scopeOf(account.role)][action];
  if (!command) throw new Error(`${accountId}이(가) 할 수 없는 일입니다: ${action}`);
  return command(context, actorOf(account), body);
}

/** 기사가 이 주문에서 받아 답을 기다리는 제안을 수락하고 배차 번호를 돌려준다. */
export async function acceptAs(context: Context, driverId: string, orderId: number): Promise<number> {
  return (await act(context, driverId, "offer.accept", { id: await pendingOffer(context, driverId, orderId) })) as number;
}

export async function pendingOffer({ tx }: Context, driverId: string, orderId: number): Promise<number> {
  const [offer] = await tx.query<{ id: number }>("SELECT id FROM offers WHERE order_id = $1 AND driver_id = $2 AND status = 'PENDING'", [orderId, driverId]);
  if (!offer) throw new Error(`${driverId}이(가) 받은 제안이 없습니다: 주문 ${orderId}번`);
  return offer.id;
}
