import { isAllowed, type Actor, type Ownership } from "@/domain/actor";
import { PERMISSIONS } from "@/domain/permissions";
import { isKnownReason, reasonLabel, type ReasonKey } from "@/domain/reasons";
import type { Queryable } from "../db/types";
import { traceLock } from "../demo/trace";
import { addNotice, noticeShippers } from "../notify";
import { CommandError } from "./error";
import type { Context } from "./perform";

/** 정산을 받는 쪽. 개인 기사이거나 소속 업체이고, 둘 중 하나만 있다. */
export type Payee = NonNullable<Ownership["payee"]>;

/** 받는 쪽이 $1(기사), $2(업체)인 것 */
export const OF_PAYEE = "payee_user_id IS NOT DISTINCT FROM $1 AND payee_org_id IS NOT DISTINCT FROM $2";

/**
 * 받는 쪽을 잠근다. 정산 확정, 지급, 이의 처리, 계좌 변경은 모두 이 잠금을 거치므로 쓰는 계좌와 '계좌 변경됨' 표시가 어긋나지 않는다.
 * 주문도 잠그는 일은 늘 주문을 먼저 잠근다. 계좌 변경은 주문을 잠그지 않으므로 서로 기다리다 멈추지 않는다.
 */
export async function lockPayee(tx: Queryable, { userId, orgId }: Payee): Promise<void> {
  if (userId) await tx.query("SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE", [userId]);
  else await tx.query("SELECT 1 FROM organizations WHERE id = $1 FOR NO KEY UPDATE", [orgId]);
  traceLock(`lockPayee(${userId ? "users" : "orgs"}) FOR NO KEY UPDATE`);
}

function allow(permission: keyof typeof PERMISSIONS, actor: Actor, target: Ownership): void {
  if (!isAllowed(PERMISSIONS[permission], actor, target)) throw new CommandError("FORBIDDEN", "이 일을 할 권한이 없습니다.");
}

function requireReason(action: ReasonKey, reason: string | null, actor: Actor): string {
  if (reason === null) throw new CommandError("INVALID_REASON", "사유를 골라 주세요.");
  if (!isKnownReason(action, reason, actor.role)) throw new CommandError("INVALID_REASON", "목록에 없는 사유입니다.");
  return reason;
}

/** 새 가상 계좌를 만든다. 계좌를 직접 입력하지 않고 순서대로 이름을 붙인다. */
async function addAccount(tx: Queryable, { userId, orgId }: Payee): Promise<number> {
  const [account] = await tx.query<{ id: number }>(
    `INSERT INTO payout_accounts (payee_user_id, payee_org_id, label, status)
     SELECT $1, $2, $3 || ' (' || count(*) + 1 || '번째)', 'REVIEW' FROM payout_accounts WHERE ${OF_PAYEE} RETURNING id`,
    [userId, orgId, `가상 계좌 ${userId ?? orgId}`],
  );
  return account!.id;
}

/** '계좌 변경됨'을 표시한 정산을 기록하고 내는 쪽에 알린다. */
export async function noteAccountChanged({ tx, emit }: Context, actor: Actor, settlementId: number, orderId: number, payer: string): Promise<void> {
  await emit({ entity: "settlement", entityId: settlementId, orderId, action: "settlement.accountChanged", actor });
  await noticeShippers(tx, payer, orderId, "받는 쪽의 계좌가 바뀌었습니다. 지급하기 전에 확인해 주세요.");
}

/** 새 계좌를 쓰기 시작한다. 잔액이 남은 정산과 다음에 처음 확정될 정산에 '계좌 변경됨'을 표시하고, 내는 쪽에 알린다. */
async function switchAccount(context: Context, actor: Actor, payee: Payee, accountId: number): Promise<void> {
  const { tx } = context;
  const params = [payee.userId, payee.orgId];
  await tx.query(`UPDATE payout_accounts SET status = 'OLD' WHERE ${OF_PAYEE} AND status = 'ACTIVE'`, params);
  await tx.query("UPDATE payout_accounts SET status = 'ACTIVE', warn_next_settlement = true WHERE id = $1", [accountId]);
  const settlements = await tx.query<{ id: number; order_id: number; payer: string }>(
    `UPDATE settlements s SET account_changed = true FROM dispatches d
     WHERE d.id = s.dispatch_id AND s.status IN ('UNPAID', 'PARTIAL') AND s.payee_user_id IS NOT DISTINCT FROM $1 AND s.payee_org_id IS NOT DISTINCT FROM $2
     RETURNING s.id, d.order_id, s.payer_org_id AS payer`,
    params,
  );
  for (const { id, order_id, payer } of settlements.sort((a, b) => a.id - b.id)) await noteAccountChanged(context, actor, id, order_id, payer);
}

/** 개인 기사가 계좌 변경을 요청한다. 승인 전까지는 기존 계좌를 쓴다. */
export async function requestAccount({ tx, emit }: Context, actor: Actor): Promise<void> {
  const payee: Payee = { userId: actor.id, orgId: null };
  // 소속 기사의 운송료는 업체가 받으므로 본인 계좌가 없다.
  allow("account.request", actor, { payee: actor.orgId ? { userId: null, orgId: actor.orgId } : payee });
  await lockPayee(tx, payee);
  const [waiting] = await tx.query(`SELECT 1 FROM payout_accounts WHERE ${OF_PAYEE} AND status = 'REVIEW'`, [payee.userId, null]);
  if (waiting) throw new CommandError("BLOCKED", "이미 심사 중인 계좌가 있습니다.");
  await emit({ entity: "account", entityId: await addAccount(tx, payee), action: "account.request", actor });
}

/** 심사 중인 계좌를 승인하거나 반려한다. */
export async function reviewAccount(context: Context, action: "account.approve" | "account.reject", actor: Actor, id: number, reason: string | null = null): Promise<void> {
  const { tx, emit } = context;
  allow("account.review", actor, {});
  if (action === "account.reject") requireReason(action, reason, actor);
  const find = async () =>
    (await tx.query<Payee & { status: string }>('SELECT payee_user_id AS "userId", payee_org_id AS "orgId", status FROM payout_accounts WHERE id = $1', [id]))[0];
  const payee = await find();
  if (!payee) throw new CommandError("NOT_FOUND", "찾을 수 없습니다.");
  await lockPayee(tx, payee);
  if ((await find())!.status !== "REVIEW") throw new CommandError("ALREADY_HANDLED", "이미 심사한 계좌입니다.");

  await emit({ entity: "account", entityId: id, action, actor, reason });
  if (action === "account.approve") await switchAccount(context, actor, payee, id);
  else await tx.query("UPDATE payout_accounts SET status = 'REJECTED' WHERE id = $1", [id]);
  if (payee.userId) {
    await addNotice(tx, payee.userId, null, action === "account.approve" ? "계좌 변경이 승인됐습니다. 앞으로 새 계좌로 지급됩니다." : `계좌 변경이 반려됐습니다. 사유: ${reasonLabel(action, reason!)}`);
  }
}

/** 로그인이 없는 소속 업체의 계좌를 관리자가 사유를 남기고 바로 바꾼다. */
export async function changeOrgAccount(context: Context, actor: Actor, orgId: string, reason: string | null): Promise<void> {
  const { tx, emit } = context;
  const payee: Payee = { userId: null, orgId };
  allow("account.changeForOrg", actor, { payee });
  requireReason("account.changeForOrg", reason, actor);
  const [org] = await tx.query("SELECT 1 FROM organizations WHERE id = $1 AND kind = 'CARRIER'", [orgId]);
  if (!org) throw new CommandError("NOT_FOUND", "찾을 수 없습니다.");
  await lockPayee(tx, payee);
  const id = await addAccount(tx, payee);
  await emit({ entity: "account", entityId: id, action: "account.changeForOrg", actor, reason });
  await switchAccount(context, actor, payee, id);
}

/** 가입한 기사를 승인하거나 반려한다. 승인하면 그 뒤에 보내는 제안부터 받는다. */
export async function reviewMember({ tx, emit }: Context, action: "member.approve" | "member.reject", actor: Actor, id: string, reason: string | null = null): Promise<void> {
  allow("member.review", actor, {});
  if (action === "member.reject") requireReason(action, reason, actor);
  const approval = action === "member.approve" ? "APPROVED" : "REJECTED";
  const [member] = await tx.query("UPDATE users SET approval = $2 WHERE id = $1 AND approval = 'PENDING' RETURNING id", [id, approval]);
  if (!member) {
    const [known] = await tx.query("SELECT 1 FROM users WHERE id = $1", [id]);
    throw known ? new CommandError("ALREADY_HANDLED", "이미 심사한 회원입니다.") : new CommandError("NOT_FOUND", "찾을 수 없습니다.");
  }
  await emit({ entity: "member", entityId: id, action, actor, reason });
  await addNotice(tx, id, null, action === "member.approve" ? "가입이 승인됐습니다. 이제 제안을 받을 수 있습니다." : `가입이 반려됐습니다. 사유: ${reasonLabel(action, reason!)}`);
}
