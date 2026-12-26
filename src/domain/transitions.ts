import { isAllowed, type Actor, type Grants, type Ownership } from "./actor";
import { isKnownReason } from "./reasons";
import { STATUS_LABELS, type CloseReason, type Entity, type Status } from "./status";

/** 상태만으로 정할 수 없는 조건을 판단하는 값 */
export interface Facts extends Ownership {
  now: Date;
  startsAt?: Date;
  orderStatus?: Status<"order">;
  remaining?: number;
  closeReason?: CloseReason | null;
  /** 주문에 딸린 모든 배차의 상태 */
  dispatches?: Status<"dispatch">[];
  /** 주문에 딸린 모든 정산의 상태 */
  settlements?: Status<"settlement">[];
  disputed?: boolean;
}

interface Definition<E extends Entity> {
  label: string;
  from: readonly (Status<E> | null)[];
  to: readonly Status<E>[];
  by: Grants;
  /** 상태는 그대로 두고 기록만 남긴다. */
  keepsStatus?: true;
  reason?: "required" | "optional";
  /** 막아야 하면 이유를 돌려준다. */
  guard?: (facts: Facts) => string | null;
}

interface Rule extends Omit<Definition<Entity>, "from" | "to"> {
  entity: Entity;
  from: readonly (Status | null)[];
  to: readonly Status[];
}

const rule = <E extends Entity>(entity: E, definition: Definition<E>): Rule => ({ entity, ...definition }) as Rule;

const started = (f: Facts) => f.now.getTime() >= f.startsAt!.getTime();
const beforeStart = (f: Facts) => (started(f) ? "운행 시작 시각이 지났습니다." : null);
const canReopen = (f: Facts) => f.closeReason === "FULL" && f.remaining! > 0 && !started(f);
const all = (f: Facts, ...allowed: Status<"dispatch">[]) => f.dispatches!.every((s) => allowed.includes(s));

/** 취소되지 않은 배차가 모두 정산까지 끝났는지. 배차가 없거나 모두 취소됐으면 끝난 것이다. */
function allPaid(f: Facts): boolean {
  const settlements = f.settlements ?? [];
  return all(f, "SETTLED", "CANCELLED") && f.dispatches!.filter((s) => s === "SETTLED").length === settlements.length && settlements.every((s) => s === "COMPLETED");
}

/** 빈자리를 채우는 제안과 수락에 똑같이 적용한다. */
export function vacancyProblem(f: Facts): string | null {
  if (f.orderStatus !== "OPEN") return "모집이 마감된 주문입니다.";
  if (f.remaining! <= 0) return "남은 자리가 없습니다.";
  return beforeStart(f);
}

/**
 * 상태 전이표. 설계안 2-3의 표와 한 줄씩 대응한다.
 * 화면의 버튼 표시와 서버의 허용 판단이 모두 이 표를 쓰고, 최종 판단은 서버가 한다.
 */
export const RULES = {
  "order.create": rule("order", { label: "주문 등록", from: [null], to: ["OPEN"], by: { shipper: "own", admin: "any" }, guard: beforeStart }),
  "order.fill": rule("order", {
    label: "정원이 참",
    from: ["OPEN"],
    to: ["CLOSED"],
    by: { system: "any" },
    guard: (f) => (f.remaining === 0 ? null : "아직 남은 자리가 있습니다."),
  }),
  "order.close": rule("order", { label: "모집 마감", from: ["OPEN"], to: ["CLOSED"], by: { shipper: "own", admin: "any" } }),
  "order.expire": rule("order", {
    label: "운행 시작 시각 경과",
    from: ["OPEN"],
    to: ["CLOSED"],
    by: { system: "any" },
    guard: (f) => (started(f) ? null : "아직 운행 시작 시각 전입니다."),
  }),
  "order.reopen": rule("order", {
    label: "다시 모집",
    from: ["CLOSED"],
    to: ["OPEN"],
    by: { system: "any" },
    guard: (f) => (canReopen(f) ? null : "다시 모집할 수 없는 주문입니다."),
  }),
  "order.cancel": rule("order", {
    label: "주문 취소",
    from: ["OPEN", "CLOSED"],
    to: ["CANCELLED"],
    by: { shipper: "own", admin: "any" },
    reason: "required",
    guard: (f) => (all(f, "CONFIRMED", "CANCELLED") ? null : "이미 운행을 시작한 차량이 있어 취소할 수 없습니다."),
  }),
  "order.finish": rule("order", {
    label: "주문 종료",
    from: ["CLOSED"],
    to: ["DONE"],
    by: { system: "any" },
    guard: (f) => (!canReopen(f) && allPaid(f) ? null : "아직 정산이 끝나지 않은 배차가 있습니다."),
  }),

  "offer.accept": rule("offer", { label: "수락", from: ["PENDING"], to: ["ACCEPTED"], by: { driver: "own" }, guard: vacancyProblem }),
  "offer.decline": rule("offer", { label: "거절", from: ["PENDING"], to: ["DECLINED"], by: { driver: "own" }, reason: "optional" }),
  "offer.close": rule("offer", { label: "제안 마감", from: ["PENDING"], to: ["CLOSED"], by: { system: "any" } }),

  "dispatch.start": rule("dispatch", { label: "운행 시작", from: ["CONFIRMED"], to: ["IN_PROGRESS"], by: { driver: "own" } }),
  "dispatch.cancel": rule("dispatch", {
    label: "배차 취소",
    from: ["CONFIRMED"],
    to: ["CANCELLED"],
    by: { driver: "own", admin: "any" },
    reason: "required",
  }),
  "dispatch.cancelWithOrder": rule("dispatch", { label: "주문 취소에 따른 취소", from: ["CONFIRMED"], to: ["CANCELLED"], by: { system: "any" } }),
  "dispatch.revoke": rule("dispatch", {
    label: "회수",
    from: ["IN_PROGRESS", "NEEDS_REVIEW", "REWORK"],
    to: ["CANCELLED"],
    by: { admin: "any" },
    reason: "required",
  }),
  "dispatch.report": rule("dispatch", {
    label: "완료 보고",
    from: ["IN_PROGRESS", "REWORK"],
    to: ["REPORTED", "NEEDS_REVIEW"],
    by: { driver: "own" },
  }),
  // 완료가 확인되면 바로 정산 장부에 등록된다. 정산과 원장은 confirmAndSettle이 함께 만든다.
  "dispatch.confirm": rule("dispatch", { label: "완료 확인", from: ["REPORTED"], to: ["SETTLED"], by: { shipper: "own" } }),
  "dispatch.flag": rule("dispatch", { label: "이상 신고", from: ["REPORTED"], to: ["NEEDS_REVIEW"], by: { shipper: "own" }, reason: "required" }),
  "dispatch.confirmFor": rule("dispatch", { label: "대리 확인", from: ["REPORTED"], to: ["SETTLED"], by: { admin: "any" }, reason: "required" }),
  "dispatch.approve": rule("dispatch", { label: "정상 처리", from: ["NEEDS_REVIEW"], to: ["SETTLED"], by: { admin: "any" }, reason: "required" }),
  "dispatch.requestRework": rule("dispatch", {
    label: "보완 요청",
    from: ["NEEDS_REVIEW"],
    to: ["REWORK"],
    by: { admin: "any" },
    reason: "required",
  }),

  "settlement.pay": rule("settlement", {
    label: "지급 입력",
    from: ["UNPAID", "PARTIAL"],
    to: ["PARTIAL", "AWAITING_RECEIPT"],
    by: { shipper: "own" },
    guard: (f) => (f.disputed ? "이의를 처리한 뒤에 지급할 수 있습니다." : null),
  }),
  "settlement.receive": rule("settlement", {
    label: "수령 확인",
    from: ["AWAITING_RECEIPT"],
    to: ["COMPLETED"],
    by: { driver: "payee", admin: "orgPayee" },
    guard: (f) => (f.disputed ? "이의를 처리한 뒤에 수령을 확인할 수 있습니다." : null),
  }),
  "settlement.dispute": rule("settlement", {
    label: "이의 제기",
    from: ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"],
    to: ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"],
    by: { shipper: "own", driver: "payee", admin: "orgPayee" },
    keepsStatus: true,
    reason: "required",
    guard: (f) => (f.disputed ? "이미 처리 중인 이의가 있습니다." : null),
  }),
  "settlement.resolve": rule("settlement", {
    label: "이의 처리",
    from: ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"],
    to: ["UNPAID", "PARTIAL", "AWAITING_RECEIPT"],
    by: { admin: "any" },
    reason: "required",
    guard: (f) => (f.disputed ? null : "처리할 이의가 없습니다."),
  }),
} satisfies Record<string, Rule>;

export type Action = keyof typeof RULES;
export const ACTIONS = Object.keys(RULES) as Action[];
export const ruleOf = (action: Action): Rule => RULES[action];

export type Refusal =
  | { code: "FORBIDDEN"; message: string }
  | { code: "ALREADY_HANDLED"; message: string }
  | { code: "BLOCKED"; message: string }
  | { code: "INVALID_REASON"; message: string };

/** 행동할 수 있으면 null, 없으면 거절하는 이유를 돌려준다. */
export function refusal(action: Action, actor: Actor, status: Status | null, facts: Facts): Refusal | null {
  const { by, from, guard, label, entity } = ruleOf(action);
  if (!isAllowed(by, actor, facts)) return { code: "FORBIDDEN", message: `${label} 권한이 없습니다.` };
  if (!from.includes(status)) {
    const now = status && (STATUS_LABELS[entity] as Record<string, string>)[status];
    return { code: "ALREADY_HANDLED", message: `이미 처리됐습니다. 현재 상태: ${now ?? "없음"}` };
  }
  const blocked = guard?.(facts);
  return blocked ? { code: "BLOCKED", message: blocked } : null;
}

/** 사유는 정해진 목록에서만 고른다. 자유 입력으로 실제 정보가 들어가는 것을 막는다. */
export function reasonRefusal(action: Action, reason: string | null, actor: Actor): Refusal | null {
  const { reason: need } = ruleOf(action);
  if (reason === null) return need === "required" ? { code: "INVALID_REASON", message: "사유를 골라 주세요." } : null;
  return need && isKnownReason(action, reason, actor.role) ? null : { code: "INVALID_REASON", message: "목록에 없는 사유입니다." };
}
