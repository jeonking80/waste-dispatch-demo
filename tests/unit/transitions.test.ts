import { describe, expect, test } from "vitest";
import { SYSTEM, isAllowed, type Actor } from "@/domain/actor";
import { PERMISSIONS } from "@/domain/permissions";
import { REASONS } from "@/domain/reasons";
import { statusesOf, type Status } from "@/domain/status";
import { SPEC } from "../support/spec";
import { ACTIONS, reasonRefusal, refusal, ruleOf, type Action, type Facts } from "@/domain/transitions";

const actor = (role: "shipper" | "driver" | "admin", id: string, orgId: string | null, approved = true): Actor => ({ role, id, orgId, approved });

const ACTORS = {
  배출자: actor("shipper", "s1", "org-s"),
  "다른 배출자": actor("shipper", "s2", "org-other"),
  기사: actor("driver", "d1", null),
  "다른 기사": actor("driver", "d2", null),
  "승인 대기 기사": actor("driver", "d1", null, false),
  관리자: actor("admin", "a1", null),
  시스템: SYSTEM,
};
type Who = keyof typeof ACTORS;

const NOW = new Date("2026-12-24T00:00:00Z");
const BEFORE = new Date("2026-12-24T01:00:00Z");
const PAST = new Date("2026-12-23T23:00:00Z");

/** 상태와 사람만 따지도록 나머지 조건은 모두 통과하게 한 값 */
function passing(action: Action, payee: Facts["payee"] = { userId: "d1", orgId: null }): Facts {
  const facts: Facts = {
    now: NOW,
    startsAt: action === "order.expire" ? PAST : BEFORE,
    orderStatus: "OPEN",
    remaining: action === "order.fill" || action === "order.finish" ? 0 : 1,
    closeReason: "FULL",
    dispatches: action === "order.finish" ? ["SETTLED"] : ["CONFIRMED"],
    settlements: action === "order.finish" ? ["COMPLETED"] : [],
    disputed: action === "settlement.resolve",
    shipperOrgId: "org-s",
  };
  if (ruleOf(action).entity === "settlement") facts.payee = payee;
  else facts.driverId = "d1";
  return facts;
}

test("전이표에는 설계안의 행동 24개만 있다", () => {
  expect(SPEC).toHaveLength(24);
  expect([...ACTIONS].sort()).toEqual(SPEC.map(([action]) => action).sort());
  for (const [action, , , to] of SPEC) expect([...ruleOf(action).to], action).toEqual(to);
});

test("상태 × 행동 × 역할의 모든 조합에서 표에 있는 것만 통과한다", () => {
  const wrong: string[] = [];
  let checked = 0;
  for (const [action, from, by] of SPEC) {
    for (const status of [null, ...statusesOf(ruleOf(action).entity)]) {
      for (const who of Object.keys(ACTORS) as Who[]) {
        checked++;
        const allowed = refusal(action, ACTORS[who], status, passing(action)) === null;
        if (allowed !== (from.includes(status) && (by as string[]).includes(who))) wrong.push(`${action} / ${status} / ${who}: ${allowed}`);
      }
    }
  }
  expect(wrong).toEqual([]);
  // 상태는 '없음'을 포함해 주문 5, 제안 5, 배차 8, 정산 5
  expect(checked).toBe((7 * 5 + 3 * 5 + 10 * 8 + 4 * 5) * Object.keys(ACTORS).length);
});

test("소속 업체가 받는 정산은 기사가 아니라 관리자가 대신한다", () => {
  const byOrg = { userId: null, orgId: "org-c" };
  const member = actor("driver", "d1", "org-c");
  for (const action of ["settlement.receive", "settlement.dispute"] as const) {
    expect(refusal(action, member, "AWAITING_RECEIPT", passing(action, byOrg))?.code).toBe("FORBIDDEN");
    expect(refusal(action, ACTORS.관리자, "AWAITING_RECEIPT", passing(action, byOrg))).toBeNull();
    // 개인 기사가 받는 정산은 관리자가 대신할 수 없다.
    expect(refusal(action, ACTORS.관리자, "AWAITING_RECEIPT", passing(action))?.code).toBe("FORBIDDEN");
  }
});

describe("상태만으로 정할 수 없는 조건", () => {
  const cases: [string, Action, Who, Status | null, Partial<Facts>, boolean][] = [
    ["지난 시간대로는 등록할 수 없다", "order.create", "배출자", null, { startsAt: PAST }, false],
    ["시작 시각이 되면 등록할 수 없다", "order.create", "배출자", null, { startsAt: NOW }, false],
    ["자리가 남았으면 정원이 찬 것이 아니다", "order.fill", "시스템", "OPEN", { remaining: 1 }, false],
    ["시작 시각 전에는 시간 경과로 마감하지 않는다", "order.expire", "시스템", "OPEN", { startsAt: BEFORE }, false],
    ["시작 시각이 되면 마감한다", "order.expire", "시스템", "OPEN", { startsAt: NOW }, true],
    ["직접 마감한 주문은 다시 열지 않는다", "order.reopen", "시스템", "CLOSED", { closeReason: "MANUAL" }, false],
    ["시간이 지나 마감한 주문은 다시 열지 않는다", "order.reopen", "시스템", "CLOSED", { closeReason: "EXPIRED" }, false],
    ["시작 시각이 지나면 다시 열지 않는다", "order.reopen", "시스템", "CLOSED", { startsAt: NOW }, false],
    ["빈자리가 없으면 다시 열지 않는다", "order.reopen", "시스템", "CLOSED", { remaining: 0 }, false],
    ["배차가 없는 주문은 취소할 수 있다", "order.cancel", "배출자", "OPEN", { dispatches: [] }, true],
    ["회수된 배차는 주문 취소를 막지 않는다", "order.cancel", "배출자", "OPEN", { dispatches: ["CANCELLED", "CONFIRMED"] }, true],
    ["운행 중이면 주문을 취소할 수 없다", "order.cancel", "배출자", "OPEN", { dispatches: ["CONFIRMED", "IN_PROGRESS"] }, false],
    ["운행이 끝났어도 주문을 취소할 수 없다", "order.cancel", "관리자", "CLOSED", { dispatches: ["SETTLED"] }, false],
    ["확정된 배차 없이 마감된 주문은 종료한다", "order.finish", "시스템", "CLOSED", { dispatches: [], settlements: [], remaining: 2, closeReason: "MANUAL" }, true],
    ["끝나지 않은 배차가 있으면 종료하지 않는다", "order.finish", "시스템", "CLOSED", { dispatches: ["SETTLED", "REPORTED"] }, false],
    ["지급 대기인 정산이 있으면 종료하지 않는다", "order.finish", "시스템", "CLOSED", { settlements: ["UNPAID"] }, false],
    ["일부만 지급했으면 종료하지 않는다", "order.finish", "시스템", "CLOSED", { settlements: ["PARTIAL"] }, false],
    ["수령을 확인하기 전에는 종료하지 않는다", "order.finish", "시스템", "CLOSED", { settlements: ["AWAITING_RECEIPT"] }, false],
    ["정산이 끝나면 종료한다", "order.finish", "시스템", "CLOSED", { settlements: ["COMPLETED"] }, true],
    ["정산 하나만 끝났으면 종료하지 않는다", "order.finish", "시스템", "CLOSED", { dispatches: ["SETTLED", "SETTLED"], settlements: ["COMPLETED", "AWAITING_RECEIPT"] }, false],
    ["정산이 없는 배차가 있으면 종료하지 않는다", "order.finish", "시스템", "CLOSED", { dispatches: ["SETTLED", "SETTLED"], settlements: ["COMPLETED"] }, false],
    ["취소된 배차는 정산이 없어도 종료한다", "order.finish", "시스템", "CLOSED", { dispatches: ["SETTLED", "CANCELLED"], settlements: ["COMPLETED"] }, true],
    ["다시 모집할 주문은 종료하지 않는다", "order.finish", "시스템", "CLOSED", { dispatches: ["CANCELLED"], settlements: [], remaining: 1 }, false],
    ["시작 시각이 지난 뒤 마지막 배차가 취소되면 종료한다", "order.finish", "시스템", "CLOSED", { dispatches: ["CANCELLED"], settlements: [], remaining: 1, startsAt: PAST }, true],
    ["마감된 주문은 수락할 수 없다", "offer.accept", "기사", "PENDING", { orderStatus: "CLOSED" }, false],
    ["자리가 없으면 수락할 수 없다", "offer.accept", "기사", "PENDING", { remaining: 0 }, false],
    ["시작 시각이 되면 수락할 수 없다", "offer.accept", "기사", "PENDING", { startsAt: NOW }, false],
    ["예정 시각 전에도 운행을 시작할 수 있다", "dispatch.start", "기사", "CONFIRMED", { startsAt: BEFORE }, true],
    ["이의 처리 중에는 수령을 확인할 수 없다", "settlement.receive", "기사", "AWAITING_RECEIPT", { disputed: true }, false],
    ["이의 처리 중에는 지급할 수 없다", "settlement.pay", "배출자", "UNPAID", { disputed: true }, false],
    ["일부 지급한 뒤의 이의도 지급을 막는다", "settlement.pay", "배출자", "PARTIAL", { disputed: true }, false],
    ["진행 중인 이의가 있으면 또 낼 수 없다", "settlement.dispute", "기사", "PARTIAL", { disputed: true }, false],
    ["이의가 없으면 처리할 수 없다", "settlement.resolve", "관리자", "PARTIAL", { disputed: false }, false],
  ];
  test.each(cases)("%s", (_name, action, who, status, facts, allowed) => {
    const result = refusal(action, ACTORS[who], status, { ...passing(action), ...facts });
    expect(result?.code ?? null).toBe(allowed ? null : "BLOCKED");
  });
});

describe("사유", () => {
  test("필수인 행동은 사유가 없으면 거부하고, 목록에 있는 값만 받는다", () => {
    const required = ["order.cancel", "dispatch.cancel", "dispatch.revoke", "dispatch.flag", "dispatch.confirmFor", "dispatch.approve", "dispatch.requestRework", "settlement.dispute", "settlement.resolve"];
    expect(ACTIONS.filter((a) => ruleOf(a).reason === "required").sort()).toEqual(required.sort());
    expect(ACTIONS.filter((a) => ruleOf(a).reason === "optional")).toEqual(["offer.decline"]);
    for (const action of ACTIONS) {
      const { reason } = ruleOf(action);
      expect(reasonRefusal(action, null, ACTORS["관리자"]) === null, action).toBe(reason !== "required");
      for (const bad of ["직접 입력한 글", "", "toString", "constructor"]) expect(reasonRefusal(action, bad, ACTORS["관리자"])?.code, action).toBe("INVALID_REASON");
      const listed = Object.keys((REASONS as Record<string, object>)[action] ?? {});
      expect(listed.length > 0, action).toBe(Boolean(reason));
      for (const good of listed) expect(reasonRefusal(action, good, ACTORS["관리자"]), action).toBeNull();
    }
  });
});

test("상태를 바꾸지 않는 권한도 설계안의 권한표와 같다", () => {
  const target = { shipperOrgId: "org-s", driverId: "d1" };
  const who = (name: keyof typeof PERMISSIONS, t: Parameters<typeof isAllowed>[2] = target) =>
    (Object.keys(ACTORS) as Who[]).filter((w) => isAllowed(PERMISSIONS[name], ACTORS[w], t));
  expect(who("order.view")).toEqual(["배출자", "기사", "관리자"]);
  expect(who("events.view")).toEqual(["배출자", "기사", "관리자"]);
  expect(who("order.reassign")).toEqual(["관리자"]);
  expect(who("member.review")).toEqual(["관리자"]);
  expect(who("account.review")).toEqual(["관리자"]);
  expect(who("account.request", { payee: { userId: "d1", orgId: null } })).toEqual(["기사"]);
  expect(who("account.request", { payee: { userId: null, orgId: "org-c" } })).toEqual([]);
  expect(who("account.request")).toEqual([]); // 누가 받는지 모르면 허용하지 않는다.
  expect(who("account.changeForOrg", { payee: { userId: null, orgId: "org-c" } })).toEqual(["관리자"]);
  expect(who("account.changeForOrg", { payee: { userId: "d1", orgId: null } })).toEqual([]);
});
