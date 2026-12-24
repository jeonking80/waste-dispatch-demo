import type { Actor } from "@/domain/actor";

/**
 * 볼 수 있는 것만 고르는 SQL 조건. 조회와 실시간 알림이 함께 쓴다. 설계안 2-1의 '보기' 권한.
 * 조건에는 늘 $1(배출자는 업체, 기사와 관리자는 본인) 하나만 쓴다.
 */
export interface Visible {
  sql: string;
  key: string | null;
}

function visible(actor: Actor, conditions: { shipper: string; driver: string }): Visible {
  if (actor.role === "admin") return { sql: "$1::text IS NOT NULL", key: actor.id };
  if (actor.role === "shipper") return { sql: `(${conditions.shipper})`, key: actor.orgId };
  if (actor.role === "driver") return { sql: `(${conditions.driver})`, key: actor.id };
  return { sql: "$1::text IS NULL AND false", key: null };
}

/** 주문: 자기 업체 것, 제안받은 것 */
export const visibleOrders = (actor: Actor) =>
  visible(actor, {
    shipper: "o.shipper_org_id = $1",
    driver: "EXISTS (SELECT 1 FROM offers f WHERE f.order_id = o.id AND f.driver_id = $1)",
  });

/** 배차: 자기 주문의 것, 본인 것 */
export const visibleDispatches = (actor: Actor) => visible(actor, { shipper: "o.shipper_org_id = $1", driver: "d.driver_id = $1" });

/** 정산: 내는 업체, 받는 본인. 소속 업체가 받는 정산은 기사에게 보이지 않는다. */
export const visibleSettlements = (actor: Actor) => visible(actor, { shipper: "s.payer_org_id = $1", driver: "s.payee_user_id = $1" });

const OWN_ENTITIES = `
  WHEN 'offer' THEN EXISTS (SELECT 1 FROM offers f WHERE f.id::text = e.entity_id AND f.driver_id = $1)
  WHEN 'dispatch' THEN EXISTS (SELECT 1 FROM dispatches d WHERE d.id::text = e.entity_id AND d.driver_id = $1)
  WHEN 'settlement' THEN EXISTS (SELECT 1 FROM settlements s WHERE s.id::text = e.entity_id AND s.payee_user_id = $1)`;
const OWN_ORDER = "EXISTS (SELECT 1 FROM orders o WHERE o.id = e.order_id AND o.shipper_org_id = $1)";

// 주문에 딸리지 않은 변경은 당사자에게만 보낸다.
const OWN_PROFILE = `
  WHEN 'member' THEN e.entity_id = $1
  WHEN 'account' THEN EXISTS (SELECT 1 FROM payout_accounts a WHERE a.id::text = e.entity_id AND a.payee_user_id = $1)
  WHEN 'vehicle' THEN EXISTS (SELECT 1 FROM vehicles v WHERE v.id = e.entity_id AND v.driver_id = $1)`;

/** 화면에 알릴 변경 */
export const visibleChanges = (actor: Actor) =>
  visible(actor, {
    shipper: OWN_ORDER,
    driver: `CASE e.entity WHEN 'order' THEN EXISTS (SELECT 1 FROM offers f WHERE f.order_id = e.order_id AND f.driver_id = $1) ${OWN_ENTITIES} ${OWN_PROFILE} ELSE false END`,
  });

/** 진행 기록: 배출자는 자기 주문 전체, 기사는 자기 제안과 배차만 */
export const visibleHistory = (actor: Actor) => visible(actor, { shipper: OWN_ORDER, driver: `CASE e.entity ${OWN_ENTITIES} ELSE false END` });
