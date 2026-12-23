import { afterAll, beforeAll, expect, test } from "vitest";
import { adjacentZones, type Zone } from "@/domain/catalog";
import { migrate } from "@/server/db/migrate";
import { openPglite } from "@/server/db/pglite";
import { seedIfEmpty } from "@/server/db/reset";
import type { Db } from "@/server/db/types";

let db: Db;
beforeAll(async () => {
  db = await openPglite();
  await migrate(db);
  await seedIfEmpty(db);
});
afterAll(() => db.close());

const drivers = async (zones: Zone[], tonnage: number, waste: string) =>
  (
    await db.query<{ id: string }>(
      `SELECT u.id FROM users u JOIN vehicles v ON v.driver_id = u.id
       WHERE u.approval = 'APPROVED' AND v.zones && $1 AND v.tonnage = $2 AND $3 = ANY (v.waste_types) ORDER BY u.id`,
      [zones, tonnage, waste],
    )
  ).map((r) => r.id);

test("설계안의 계정 구성과 같다", async () => {
  const groups = await db.query(
    "SELECT role, approval, org_id IS NOT NULL AS member, count(*) AS n FROM users GROUP BY 1, 2, 3 ORDER BY 1, 2, 3",
  );
  expect(groups).toEqual([
    { role: "admin", approval: "APPROVED", member: false, n: 1 },
    { role: "driver", approval: "APPROVED", member: false, n: 7 },
    { role: "driver", approval: "APPROVED", member: true, n: 4 },
    { role: "driver", approval: "PENDING", member: false, n: 1 },
    { role: "shipper", approval: "APPROVED", member: true, n: 3 },
  ]);
  expect(await db.query("SELECT kind, count(*) AS n FROM sites GROUP BY 1 ORDER BY 1")).toEqual([
    { kind: "LOADING", n: 6 },
    { kind: "UNLOADING", n: 3 },
  ]);
  // 테이블 16개와 관리용 2개
  expect(await db.query("SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")).toEqual([{ n: 18 }]);
});

test("돈을 받는 쪽은 모두 사용 중인 계좌가 있다", async () => {
  const missing = await db.query(
    `SELECT u.id FROM users u WHERE u.role = 'driver' AND NOT EXISTS (
       SELECT 1 FROM payout_accounts a WHERE a.status = 'ACTIVE'
         AND ((u.org_id IS NULL AND a.payee_user_id = u.id) OR a.payee_org_id = u.org_id))`,
  );
  expect(missing).toEqual([]);
});

test("시나리오 5의 주문에 맞는 1권역 기사가 10명이다", async () => {
  expect(await drivers([1], 15, "CONCRETE")).toHaveLength(10);
});

test("4권역의 15톤 주문은 인접 권역으로 넓혀야 기사를 찾는다", async () => {
  expect(await drivers([4], 15, "CONCRETE")).toEqual([]);
  expect(await drivers([4, ...adjacentZones(4)], 15, "CONCRETE")).toEqual(["driver-06", "driver-07", "driver-09"]);
});
