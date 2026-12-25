import { ZONES, adjacentZones, type Zone } from "@/domain/catalog";
import type { Queryable } from "./db/types";

/** 주문 o와 같은 시간에 이미 맡은 배차 d. 기사는 한 번에 한 건만 맡을 수 있다. */
export const OVERLAPS = "d.status IN ('CONFIRMED', 'IN_PROGRESS') AND d.during && tstzrange(o.starts_at, o.ends_at)";

/**
 * 제안을 받을 수 있는 기사: 승인됐고, 휴무가 아니고, 톤수와 폐기물 종류가 맞고, 같은 시간에 다른 배차가 없다.
 * 이 주문의 답을 기다리는 중이거나 이미 맡고 있는 기사는 뺀다. $1은 주문 번호다.
 */
const AVAILABLE = `
  FROM orders o JOIN sites s ON s.id = o.loading_site_id
    JOIN vehicles v ON NOT v.on_break AND v.tonnage = o.tonnage AND o.waste_type = ANY (v.waste_types)
    JOIN users u ON u.id = v.driver_id AND u.approval = 'APPROVED'
  WHERE o.id = $1
    AND NOT EXISTS (SELECT 1 FROM offers f WHERE f.order_id = o.id AND f.driver_id = u.id AND f.status = 'PENDING')
    AND NOT EXISTS (SELECT 1 FROM dispatches d WHERE d.driver_id = u.id AND (
          (d.order_id = o.id AND d.status <> 'CANCELLED')
          OR (${OVERLAPS})))`;

/** 자동으로 제안할 기사. 같은 권역의 기사가 남은 대수보다 적으면 인접 권역까지 넓힌다. */
export async function findCandidates(db: Queryable, orderId: number): Promise<string[]> {
  const [order] = await db.query<{ zone: Zone; remaining: number }>(
    "SELECT s.zone, o.remaining_count AS remaining FROM orders o JOIN sites s ON s.id = o.loading_site_id WHERE o.id = $1",
    [orderId],
  );
  const { zone, remaining } = order!;
  // 이 주문을 거절했거나 맡았다가 취소한 기사는 뺀다. 마감된 제안만 받았던 기사에게는 다시 제안한다.
  const within = async (zones: Zone[]) =>
    (
      await db.query<{ id: string }>(
        `SELECT u.id ${AVAILABLE} AND v.zones && $2
           AND NOT EXISTS (SELECT 1 FROM offers f WHERE f.order_id = o.id AND f.driver_id = u.id AND f.status <> 'CLOSED') ORDER BY u.id`,
        [orderId, zones],
      )
    ).map((r) => r.id);
  const near = await within(ZONES.filter((z) => z === zone));
  return near.length < remaining ? within([zone, ...adjacentZones(zone)]) : near;
}

export interface Nominee {
  id: string;
  name: string;
  zones: Zone[];
  /** 이 주문에서 거절했거나 취소한 적이 있는지 */
  past: "DECLINED" | "CANCELLED" | null;
}

/** 관리자가 지정할 수 있는 기사. 권역이 다르거나 거절·취소한 기사도 지정할 수 있다. */
export function listNominees(db: Queryable, orderId: number): Promise<Nominee[]> {
  return db.query(
    `SELECT u.id, u.name, v.zones,
            CASE WHEN EXISTS (SELECT 1 FROM dispatches d WHERE d.order_id = o.id AND d.driver_id = u.id) THEN 'CANCELLED'
                 WHEN EXISTS (SELECT 1 FROM offers f WHERE f.order_id = o.id AND f.driver_id = u.id AND f.status = 'DECLINED') THEN 'DECLINED' END AS past
     ${AVAILABLE} ORDER BY s.zone = ANY (v.zones) DESC, u.id`,
    [orderId],
  );
}
