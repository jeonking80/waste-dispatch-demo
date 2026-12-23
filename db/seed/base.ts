import type { Queryable } from "@/server/db/types";
import type { WasteType, Zone } from "@/domain/catalog";

// 기본 데이터. 이름, 좌표, 계좌는 모두 만들어 낸 값이다. 설계안 2-9

const SHIPPERS = [
  { id: "shipper-a", name: "A건설(가상)", terms: 7 },
  { id: "shipper-b", name: "B토건(가상)", terms: 14 },
  { id: "shipper-c", name: "C개발(가상)", terms: 30 },
];

const CARRIERS = [
  { id: "carrier-1", name: "가운수(가상)" },
  { id: "carrier-2", name: "나운수(가상)" },
];

interface Driver {
  org?: string;
  tonnage: 15 | 25;
  wastes: WasteType[];
  zones: Zone[];
  pending?: true;
}

/**
 * 01~10은 모두 1권역, 15톤, 폐콘크리트를 맡는다(시나리오 5의 동시 수락 10명).
 * 4권역에는 25톤 1대만 있어서 15톤 주문은 3권역까지 넓혀 찾는다.
 */
const DRIVERS: Driver[] = [
  { tonnage: 15, wastes: ["CONCRETE", "ASPHALT"], zones: [1, 2] },
  { tonnage: 15, wastes: ["CONCRETE", "ASPHALT"], zones: [1, 2] },
  { tonnage: 15, wastes: ["CONCRETE", "WOOD"], zones: [1, 2] },
  { tonnage: 15, wastes: ["CONCRETE", "MIXED"], zones: [1] },
  { tonnage: 15, wastes: ["CONCRETE"], zones: [1] },
  { tonnage: 15, wastes: ["CONCRETE", "ASPHALT"], zones: [1, 3] },
  { tonnage: 15, wastes: ["CONCRETE", "WOOD", "MIXED"], zones: [1, 3] },
  { org: "carrier-1", tonnage: 15, wastes: ["CONCRETE", "ASPHALT"], zones: [1, 2] },
  { org: "carrier-1", tonnage: 15, wastes: ["CONCRETE", "WOOD"], zones: [1, 3] },
  { org: "carrier-2", tonnage: 15, wastes: ["CONCRETE", "MIXED"], zones: [1] },
  { org: "carrier-2", tonnage: 25, wastes: ["CONCRETE", "ASPHALT", "MIXED"], zones: [3, 4] },
  { tonnage: 25, wastes: ["CONCRETE", "WOOD"], zones: [2], pending: true },
];

const LOADING_SITES: { org: string; zone: Zone; x: number; y: number }[] = [
  { org: "shipper-a", zone: 1, x: 1_000, y: 1_200 },
  { org: "shipper-a", zone: 2, x: 11_500, y: 2_000 },
  { org: "shipper-b", zone: 1, x: 3_400, y: 800 },
  { org: "shipper-b", zone: 3, x: 22_100, y: 1_600 },
  { org: "shipper-c", zone: 1, x: 2_300, y: 4_100 },
  { org: "shipper-c", zone: 4, x: 33_000, y: 900 },
];

const UNLOADING_SITES: { zone: Zone; x: number; y: number }[] = [
  { zone: 1, x: 5_000, y: 6_000 },
  { zone: 2, x: 14_000, y: 7_500 },
  { zone: 4, x: 31_000, y: 5_200 },
];

const two = (n: number) => String(n).padStart(2, "0");

export async function seedBase(tx: Queryable): Promise<void> {
  for (const { id, name, terms } of SHIPPERS) {
    await tx.query("INSERT INTO organizations VALUES ($1, 'SHIPPER', $2, $3)", [id, name, terms]);
    await tx.query("INSERT INTO users VALUES ($1, $2, 'shipper', $1, 'APPROVED')", [id, name]);
  }
  for (const { id, name } of CARRIERS) {
    await tx.query("INSERT INTO organizations VALUES ($1, 'CARRIER', $2, NULL)", [id, name]);
    await addAccount(tx, null, id);
  }
  await tx.query("INSERT INTO users VALUES ('admin-01', '관리자 01', 'admin', NULL, 'APPROVED')");

  for (const [i, { org = null, tonnage, wastes, zones, pending }] of DRIVERS.entries()) {
    const no = two(i + 1);
    const id = `driver-${no}`;
    await tx.query("INSERT INTO users VALUES ($1, $2, 'driver', $3, $4)", [id, `기사 ${no}`, org, pending ? "PENDING" : "APPROVED"]);
    await tx.query("INSERT INTO vehicles (id, driver_id, tonnage, waste_types, zones) VALUES ($1, $2, $3, $4, $5)", [
      `DEMO-${no}`,
      id,
      tonnage,
      wastes,
      zones,
    ]);
    if (!org) await addAccount(tx, id, null);
  }

  const addSite = "INSERT INTO sites (id, kind, name, org_id, zone, x, y) VALUES ($1, $2, $3, $4, $5, $6, $7)";
  for (const [i, { org, zone, x, y }] of LOADING_SITES.entries()) {
    await tx.query(addSite, [`loading-${two(i + 1)}`, "LOADING", `상차 현장 ${two(i + 1)}(가상)`, org, zone, x, y]);
  }
  for (const [i, { zone, x, y }] of UNLOADING_SITES.entries()) {
    await tx.query(addSite, [`unloading-${two(i + 1)}`, "UNLOADING", `하차지 ${two(i + 1)}(가상)`, null, zone, x, y]);
  }
}

const addAccount = (tx: Queryable, userId: string | null, orgId: string | null) =>
  tx.query("INSERT INTO payout_accounts (payee_user_id, payee_org_id, label, status) VALUES ($1, $2, $3, 'ACTIVE')", [
    userId,
    orgId,
    `가상 계좌 ${userId ?? orgId}`,
  ]);
