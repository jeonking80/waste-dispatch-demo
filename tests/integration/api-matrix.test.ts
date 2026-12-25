import { afterAll, beforeAll, expect, test } from "vitest";
import { ROLE_LABELS, scopeOf } from "@/domain/accounts";
import type { CommandName } from "@/domain/activity";
import type { Actor } from "@/domain/actor";
import { reasonsFor } from "@/domain/reasons";
import { statusesOf, type Entity } from "@/domain/status";
import { ruleOf } from "@/domain/transitions";
import { COMMANDS } from "@/server/commands/catalog";
import { CommandError } from "@/server/commands/error";
import { migrate } from "@/server/db/migrate";
import { openPglite } from "@/server/db/pglite";
import { seedIfEmpty } from "@/server/db/reset";
import type { Db, Queryable } from "@/server/db/types";
import { emitter } from "@/server/events/bus";
import { seedSamples } from "../../db/seed/samples";
import { ADMIN, NORMAL, ORDER, driver, shipper } from "../support/flow-setup";
import { SPEC } from "../support/spec";

// 서버가 받는 모든 명령을, 샘플 데이터의 모든 상태에서, 모든 사람으로 실제로 실행해 본다. 실행한 것은 매번 되돌린다.

let db: Db;
beforeAll(async () => {
  db = await openPglite();
  await migrate(db);
  await seedIfEmpty(db, seedSamples);
});
afterAll(() => db.close());

const DONE = new Error("되돌리기");

/** 명령을 실행하고 결과를 돌려준 뒤 되돌린다. 허용하면 "OK", 없는 명령이면 "NO_COMMAND" */
async function attempt(actor: Actor, action: CommandName, body: object, before?: (tx: Queryable) => Promise<unknown>): Promise<string> {
  const command = COMMANDS[scopeOf(actor.role as "admin")][action];
  if (!command) return "NO_COMMAND";
  let result = "";
  await db
    .tx(async (tx) => {
      await before?.(tx);
      result = await command({ tx, emit: emitter(tx) }, actor, body as Record<string, unknown>).then(
        () => "OK",
        (error) => {
          if (error instanceof CommandError) return error.code;
          throw error;
        },
      );
      throw DONE;
    })
    .catch((error) => {
      if (error !== DONE) throw error;
    });
  return result;
}

interface Row {
  id: number;
  status: string;
  shipper: string;
  driver: string | null;
  payment: number | null;
}

const ROWS: Record<Entity, string> = {
  order: "SELECT id, status, shipper_org_id AS shipper, NULL AS driver, NULL AS payment FROM orders ORDER BY id",
  // 제안은 상태마다 1건이면 충분하다. 답을 기다리는 제안은 아직 수락할 수 있는 것을 고른다.
  offer: "SELECT DISTINCT ON (f.status) f.id, f.status, o.shipper_org_id AS shipper, f.driver_id AS driver, NULL AS payment FROM offers f JOIN orders o ON o.id = f.order_id ORDER BY f.status, f.id DESC",
  dispatch: "SELECT d.id, d.status, o.shipper_org_id AS shipper, d.driver_id AS driver, NULL AS payment FROM dispatches d JOIN orders o ON o.id = d.order_id ORDER BY d.id",
  settlement: `SELECT s.id, s.status, s.payer_org_id AS shipper, d.driver_id AS driver, (SELECT min(id) FROM payments p WHERE p.settlement_id = s.id) AS payment
    FROM settlements s JOIN dispatches d ON d.id = s.dispatch_id ORDER BY s.id`,
};

/** 정산은 받는 쪽이 개인 기사일 때와 소속 업체일 때를 모두 본다. 이의는 행동에 맞게 켜고 끈다. */
const asPayee = (row: Row, byOrg: boolean, disputed: boolean) => (tx: Queryable) =>
  tx.query(
    `UPDATE settlements SET payee_user_id = $2, payee_org_id = $3, disputed_at = CASE WHEN $4 THEN created_at END,
       disputed_by = CASE WHEN $4 THEN 'admin-01' END, dispute_reason = CASE WHEN $4 THEN 'WRONG_AMOUNT' END WHERE id = $1`,
    [row.id, byOrg ? null : row.driver, byOrg ? "carrier-1" : null, disputed && row.status !== "COMPLETED"],
  );

const people = (row: Row): Record<string, Actor> => {
  const no = row.driver?.slice(-2) ?? "01";
  return {
    배출자: shipper(row.shipper.slice(-1) as "a"),
    "다른 배출자": shipper(row.shipper === "shipper-a" ? "b" : "a"),
    기사: driver(no),
    "다른 기사": driver(no === "01" ? "02" : "01"),
    "승인 대기 기사": driver(no, null, false),
    관리자: ADMIN,
  };
};

test("화면에서 부를 수 있는 명령은 전이표가 그 역할에 허용한 것과 같다", () => {
  for (const [action, , by] of SPEC) {
    const service = by.includes("배출자") || by.includes("기사");
    // 소속 업체가 받는 정산은 관리자가 대신한다.
    const admin = by.includes("관리자") || action === "settlement.receive" || action === "settlement.dispute";
    expect([Object.hasOwn(COMMANDS.service, action), Object.hasOwn(COMMANDS.admin, action)], action).toEqual([service, admin]);
  }
});

test.each(["order", "offer", "dispatch", "settlement"] as Entity[])("%s: 상태 × 행동 × 역할의 모든 조합에서 표에 있는 것만 처리한다", async (entity) => {
  const rows = await db.query<Row>(ROWS[entity]);
  expect([...new Set(rows.map((r) => r.status))].sort()).toEqual([...statusesOf(entity)].sort());
  const wrong: string[] = [];
  const passed = new Set<string>();
  const wanted = new Set<string>();
  const specs = SPEC.filter(([action, from, by]) => ruleOf(action).entity === entity && from[0] !== null && !by.includes("시스템"));
  for (const [action, from, by] of specs) {
    for (const row of rows) {
      for (const byOrg of entity === "settlement" ? [false, true] : [false]) {
        const allowed: string[] = byOrg && (action === "settlement.receive" || action === "settlement.dispute") ? by.map((w) => (w === "기사" ? "관리자" : w)) : by;
        for (const [who, actor] of Object.entries(people(row))) {
          const [reason] = Object.keys(reasonsFor(action, actor.role));
          const body = {
            id: row.id, ...NORMAL, amount: 1, paymentId: row.payment,
            ...(ruleOf(action).reason && { reason: action === "settlement.resolve" ? "NO_GROUND" : (reason ?? null) }),
          };
          const result = await attempt(actor, action, body, entity === "settlement" ? asPayee(row, byOrg, action === "settlement.resolve") : undefined);
          const key = `${action} / ${row.status} / ${who}${byOrg ? " / 소속 업체" : ""}`;
          const can = allowed.includes(who);
          if (can && from.includes(row.status)) wanted.add(key);
          if (result === "OK") passed.add(key);
          const expected = !can ? ["FORBIDDEN", "NO_COMMAND"] : from.includes(row.status) ? ["OK", "BLOCKED"] : ["ALREADY_HANDLED"];
          if (!expected.includes(result)) wrong.push(`${key}: ${result}`);
        }
      }
    }
  }
  expect(wrong).toEqual([]);
  // 막히는 조건이 없는 건이 상태마다 1건은 있으므로, 허용한 조합은 모두 한 번 이상 실제로 처리된다.
  expect([...passed].sort()).toEqual([...wanted].sort());
});

test("이의를 처리하는 동안에는 지급할 수 있던 정산도 지급과 수령 확인이 막힌다", async () => {
  const rows = (await db.query<Row>(ROWS.settlement)).filter((r) => r.status !== "COMPLETED");
  expect(new Set(rows.map((r) => r.status)).size).toBe(3);
  for (const row of rows) {
    const { 배출자, 기사, "다른 배출자": other } = people(row);
    const [action, actor] = row.status === "AWAITING_RECEIPT" ? (["settlement.receive", 기사!] as const) : (["settlement.pay", 배출자!] as const);
    const body = { id: row.id, amount: 1 };
    expect(await attempt(actor, action, body, asPayee(row, false, false)), `${row.status} / 이의 없음`).toBe("OK");
    expect(await attempt(actor, action, body, asPayee(row, false, true)), `${row.status} / 이의 처리 중`).toBe("BLOCKED");
    // 권한이 없는 사람에게는 이의가 있는지 알려 주지 않는다.
    expect(await attempt(other!, action, body, asPayee(row, false, true)), `${row.status} / 다른 배출자`).toBe("FORBIDDEN");
  }
});

test("전이표 밖의 명령도 권한이 있는 사람만 할 수 있다", async () => {
  const [review] = await db.query<{ id: number }>("SELECT id FROM payout_accounts WHERE status = 'REVIEW'");
  const [open] = await db.query<{ id: number }>("SELECT id FROM orders WHERE status = 'OPEN' ORDER BY id LIMIT 1");
  const service: [CommandName, object, string[]][] = [
    ["order.create", { ...ORDER, date: "2098-01-01" }, ["배출자"]],
    ["account.request", {}, ["기사"]],
    ["vehicle.startBreak", {}, ["기사"]],
    ["vehicle.endBreak", {}, ["기사"]],
  ];
  const admin: [CommandName, object][] = [
    ["order.create", { ...ORDER, date: "2098-01-01" }],
    ["order.reassign", { id: open!.id, driverId: "driver-04" }],
    ["account.approve", { id: review!.id }],
    ["account.reject", { id: review!.id, reason: "UNREADABLE" }],
    ["account.changeForOrg", { orgId: "carrier-1", reason: "ORG_REQUEST" }],
    ["member.approve", { id: "driver-12" }],
    ["member.reject", { id: "driver-12", reason: "DOCUMENT_MISSING" }],
  ];
  // 전이표에 있는 것과 여기 적은 것을 합치면 서버가 받는 명령 전부다. 본인 알림을 읽는 것만 뺀다.
  const listed = (scope: "service" | "admin", more: CommandName[]) =>
    [...new Set([...SPEC.map(([a]) => a).filter((a) => Object.hasOwn(COMMANDS[scope], a)), ...more])].sort();
  expect(listed("service", [...service.map(([a]) => a), "notification.read"])).toEqual(Object.keys(COMMANDS.service).sort());
  expect(listed("admin", admin.map(([a]) => a))).toEqual(Object.keys(COMMANDS.admin).sort());

  const row = { id: 0, status: "", shipper: "shipper-a", driver: "driver-01", payment: null };
  const { 배출자, "다른 배출자": other, 기사, "승인 대기 기사": pending } = people(row);
  const everyone = { 배출자: 배출자!, "다른 배출자": other!, 기사: 기사!, "승인 대기 기사": pending!, "소속 기사": driver("08", "carrier-1") };
  for (const [action, body, by] of service) {
    for (const [who, actor] of Object.entries(everyone)) {
      const allowed = by.includes(who) || (action.startsWith("vehicle") && who === "소속 기사");
      const result = await attempt(actor, action, body);
      expect(allowed ? result !== "FORBIDDEN" : result === "FORBIDDEN", `${action} / ${who}: ${result}`).toBe(true);
    }
  }
  for (const [action, body] of admin) {
    expect(await attempt(ADMIN, action, body), action).toBe("OK");
    // 서비스 쪽에는 없는 명령이다. 관리자 쪽 처리에 서비스 계정이 들어와도 한 번 더 막는다.
    for (const [who, actor] of Object.entries(everyone)) {
      if (action !== "order.create") expect(await attempt(actor, action, body), `${action} / ${who}`).toBe("NO_COMMAND");
      if (action === "order.create" && who === "배출자") continue;
      await db.tx(async (tx) => {
        await expect(COMMANDS.admin[action]!({ tx, emit: emitter(tx) }, actor, body as Record<string, unknown>), `${action} / ${ROLE_LABELS[actor.role as "admin"]}`).rejects.toMatchObject({ code: "FORBIDDEN" });
        throw DONE;
      }).catch((error) => {
        if (error !== DONE) throw error;
      });
    }
  }
});
