import type { Role } from "./actor";
import { REASONS } from "./reasons";
import { STATUS_LABELS, type Status } from "./status";
import { RULES, ruleOf, type Action } from "./transitions";

/** 상태 전이표에는 없지만 명령이나 기록으로 남는 행동 */
const EXTRA_LABELS = {
  "order.reassign": "다시 제안",
  "vehicle.startBreak": "휴무 시작",
  "vehicle.endBreak": "휴무 해제",
  "settlement.accountChanged": "계좌 변경됨 표시",
  "account.request": "계좌 변경 요청",
  "account.approve": "계좌 변경 승인",
  "account.reject": "계좌 변경 반려",
  "account.changeForOrg": "소속 업체 계좌 변경",
  "member.approve": "회원 승인",
  "member.reject": "회원 반려",
};

export type Activity = Action | keyof typeof EXTRA_LABELS;
export type CommandName = Activity | "notification.read";

const isAction = (activity: Activity): activity is Action => Object.hasOwn(RULES, activity);

/** 사유를 꼭 골라야 하는 행동인지. 전이표 밖의 행동은 사유 목록이 있으면 모두 필수다. */
export const needsReason = (command: CommandName): boolean =>
  command in RULES ? ruleOf(command as Action).reason === "required" : Object.hasOwn(REASONS, command);

/** 기록 1건을 읽을 수 있는 말로 바꾼다. 예: 운행 시작 → 운행 중. 상태를 바꾸지 않는 행동은 이름만 쓴다. */
export function describe(activity: Activity, to: Status | null): string {
  if (!isAction(activity)) return EXTRA_LABELS[activity];
  const { label, entity, keepsStatus } = ruleOf(activity);
  const status = !keepsStatus && to && (STATUS_LABELS[entity] as Record<string, string>)[to];
  return status && status !== label ? `${label} → ${status}` : label;
}

type Notice = Partial<Record<Exclude<Role, "admin">, string>>;

/** 행동마다 상대에게 남기는 알림. 다음 상태에 따라 다르면 "행동:상태"로 적는다. */
const NOTICES: Partial<Record<Activity | `${Action}:${Status}`, Notice>> = {
  "order.create": { shipper: "관리자가 주문을 대신 등록했습니다." },
  "order.close": { shipper: "관리자가 모집을 마감했습니다." },
  "order.expire": { shipper: "운행 시작 시각이 지나 모집을 마감했습니다." },
  "order.cancel": { shipper: "관리자가 주문을 취소했습니다." },
  "offer.accept": { shipper: "기사가 수락해 배차가 확정됐습니다." },
  "dispatch.start": { shipper: "기사가 운행을 시작했습니다." },
  "dispatch.cancel": { shipper: "확정된 배차가 취소됐습니다.", driver: "관리자가 배차를 취소했습니다." },
  "dispatch.cancelWithOrder": { driver: "주문이 취소되어 배차도 취소됐습니다." },
  "dispatch.report:REPORTED": { shipper: "완료 보고가 왔습니다. 확인해 주세요." },
  "dispatch.report:NEEDS_REVIEW": { shipper: "완료 보고가 왔지만 관리자의 확인이 필요합니다." },
  "dispatch.flag": { driver: "배출자가 이상을 신고해 관리자가 확인하고 있습니다." },
  "dispatch.confirmFor": { shipper: "관리자가 완료를 대신 확인했습니다.", driver: "관리자가 완료를 확인했습니다." },
  "dispatch.approve": { shipper: "관리자가 완료 보고를 정상으로 처리했습니다.", driver: "관리자가 정상으로 처리했습니다." },
  "dispatch.requestRework": { driver: "보완 요청이 왔습니다. 내용을 확인하고 다시 보고해 주세요." },
  "dispatch.revoke": { shipper: "관리자가 배차를 회수했습니다.", driver: "관리자가 배차를 회수했습니다. 이 운행은 정산하지 않습니다." },
  "dispatch.confirm": { driver: "배출자가 완료를 확인했습니다." },
  "dispatch.settle": { shipper: "정산이 확정됐습니다. 지급 예정일을 확인해 주세요.", driver: "정산이 확정됐습니다." },
  "settlement.pay:PARTIAL": { driver: "운송료 일부가 지급됐습니다." },
  "settlement.pay:AWAITING_RECEIPT": { driver: "운송료가 지급됐습니다. 수령을 확인해 주세요." },
  "settlement.receive": { shipper: "수령이 확인되어 정산이 끝났습니다." },
  "settlement.dispute": { shipper: "받는 쪽이 정산에 이의를 냈습니다.", driver: "배출자가 정산에 이의를 냈습니다." },
  "settlement.resolve": { shipper: "관리자가 이의를 처리했습니다. 남은 금액을 확인해 주세요.", driver: "관리자가 이의를 처리했습니다. 정산 금액을 확인해 주세요." },
};

export const NEW_OFFER_NOTICE = "새 제안이 왔습니다.";

export const noticeOf = (action: Action, to: Status): Notice => NOTICES[`${action}:${to}`] ?? NOTICES[action] ?? {};
