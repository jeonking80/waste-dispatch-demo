import type { Role } from "./actor";
import { STATUS_LABELS, type Status } from "./status";
import { RULES, ruleOf, type Action } from "./transitions";

/** 상태 전이표에는 없지만 명령이나 기록으로 남는 행동 */
const EXTRA_LABELS = {
  "order.reassign": "다시 제안",
  "vehicle.startBreak": "휴무 시작",
  "vehicle.endBreak": "휴무 해제",
};

export type Activity = Action | keyof typeof EXTRA_LABELS;
export type CommandName = Activity | "notification.read";

const isAction = (activity: Activity): activity is Action => Object.hasOwn(RULES, activity);

/** 기록 1건을 읽을 수 있는 말로 바꾼다. 예: 운행 시작 → 운행 중 */
export function describe(activity: Activity, to: Status | null): string {
  if (!isAction(activity)) return EXTRA_LABELS[activity];
  const { label, entity } = ruleOf(activity);
  const status = to && (STATUS_LABELS[entity] as Record<string, string>)[to];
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
  "settlement.receive": { shipper: "기사가 수령을 확인했습니다." },
};

export const NEW_OFFER_NOTICE = "새 제안이 왔습니다.";

export const noticeOf = (action: Action, to: Status): Notice => NOTICES[`${action}:${to}`] ?? NOTICES[action] ?? {};
