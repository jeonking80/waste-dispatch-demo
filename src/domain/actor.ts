export type Role = "shipper" | "driver" | "admin";

/** 행동하는 사람. 시스템이 하는 일은 SYSTEM으로 남긴다. */
export type Actor =
  | { role: Role; id: string; orgId: string | null; approved: boolean }
  | { role: "system"; id: null; orgId: null; approved: true };

export const SYSTEM: Actor = { role: "system", id: null, orgId: null, approved: true };

/** 대상이 누구의 것인지 판단하는 값 */
export interface Ownership {
  shipperOrgId?: string | null;
  driverId?: string | null;
  /** 정산을 받는 주체. 개인 기사이면 userId, 소속 기사이면 업체의 orgId */
  payee?: { userId: string | null; orgId: string | null };
}

/**
 * own: 자기 것만
 * payee: 본인이 받는 정산과 계좌만. 소속 기사의 것은 업체가 받으므로 해당하지 않는다
 * any: 모두
 * orgPayee: 소속 업체가 받는 정산만(업체 로그인이 없어 관리자가 대신한다)
 */
export type Reach = "own" | "payee" | "any" | "orgPayee";
export type Grants = Partial<Record<Actor["role"], Reach>>;

export function isAllowed(grants: Grants, actor: Actor, target: Ownership): boolean {
  const reach = grants[actor.role];
  if (!reach || !actor.approved) return false;
  if (reach === "any") return true;
  if (reach === "payee") return actor.id !== null && actor.id === target.payee?.userId;
  if (reach === "orgPayee") return Boolean(target.payee?.orgId);
  if (actor.role === "shipper") return actor.orgId !== null && actor.orgId === target.shipperOrgId;
  if (actor.role === "driver") return actor.id === target.driverId;
  return false;
}
