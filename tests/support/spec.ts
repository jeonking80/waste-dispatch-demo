import type { Action } from "@/domain/transitions";

type Who = "배출자" | "기사" | "관리자" | "시스템";

// 설계안 2-3의 표를 코드와 따로 옮겨 적은 것. [행동, 가능한 상태, 가능한 사람, 다음 상태]
export const SPEC: [Action, (string | null)[], Who[], string[]][] = [
  ["order.create", [null], ["배출자", "관리자"], ["OPEN"]],
  ["order.fill", ["OPEN"], ["시스템"], ["CLOSED"]],
  ["order.close", ["OPEN"], ["배출자", "관리자"], ["CLOSED"]],
  ["order.expire", ["OPEN"], ["시스템"], ["CLOSED"]],
  ["order.reopen", ["CLOSED"], ["시스템"], ["OPEN"]],
  ["order.cancel", ["OPEN", "CLOSED"], ["배출자", "관리자"], ["CANCELLED"]],
  ["order.finish", ["CLOSED"], ["시스템"], ["DONE"]],
  ["offer.accept", ["PENDING"], ["기사"], ["ACCEPTED"]],
  ["offer.decline", ["PENDING"], ["기사"], ["DECLINED"]],
  ["offer.close", ["PENDING"], ["시스템"], ["CLOSED"]],
  ["dispatch.start", ["CONFIRMED"], ["기사"], ["IN_PROGRESS"]],
  ["dispatch.cancel", ["CONFIRMED"], ["기사", "관리자"], ["CANCELLED"]],
  ["dispatch.cancelWithOrder", ["CONFIRMED"], ["시스템"], ["CANCELLED"]],
  ["dispatch.revoke", ["IN_PROGRESS", "NEEDS_REVIEW", "REWORK"], ["관리자"], ["CANCELLED"]],
  ["dispatch.report", ["IN_PROGRESS", "REWORK"], ["기사"], ["REPORTED", "NEEDS_REVIEW"]],
  ["dispatch.confirm", ["REPORTED"], ["배출자"], ["VERIFIED"]],
  ["dispatch.flag", ["REPORTED"], ["배출자"], ["NEEDS_REVIEW"]],
  ["dispatch.confirmFor", ["REPORTED"], ["관리자"], ["VERIFIED"]],
  ["dispatch.approve", ["NEEDS_REVIEW"], ["관리자"], ["VERIFIED"]],
  ["dispatch.requestRework", ["NEEDS_REVIEW"], ["관리자"], ["REWORK"]],
  ["dispatch.settle", ["VERIFIED"], ["관리자"], ["SETTLED"]],
  ["settlement.pay", ["UNPAID", "PARTIAL"], ["배출자"], ["PARTIAL", "AWAITING_RECEIPT"]],
  ["settlement.receive", ["AWAITING_RECEIPT"], ["기사"], ["COMPLETED"]],
  ["settlement.dispute", ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"], ["배출자", "기사"], ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"]],
  ["settlement.resolve", ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"], ["관리자"], ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"]],
];
