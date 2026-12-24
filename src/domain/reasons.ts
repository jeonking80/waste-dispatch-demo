/** 행동마다 고를 수 있는 사유. 서버도 이 목록에 없는 값은 받지 않는다. */
export const REASONS = {
  "order.cancel": { SCHEDULE_CHANGED: "공사 일정 변경", WRONG_ENTRY: "잘못 등록함", NO_LONGER_NEEDED: "운반이 필요 없어짐" },
  "offer.decline": { SCHEDULE: "일정이 맞지 않음", DISTANCE: "거리가 멂", FARE: "운송료가 맞지 않음", OTHER: "기타" },
  "dispatch.cancel": { VEHICLE_TROUBLE: "차량 고장", HEALTH: "건강 문제", SCHEDULE: "일정 변경", ADMIN_DECISION: "관리자 조정" },
  "dispatch.revoke": { BREAKDOWN: "운행 중 고장", ACCIDENT: "사고", NOT_ACCEPTED: "운반 불인정" },
  "dispatch.flag": { NOT_DELIVERED: "운반이 확인되지 않음", WRONG_QUANTITY: "물량이 다름", WRONG_EVIDENCE: "증빙이 맞지 않음" },
  "dispatch.confirmFor": { NO_RESPONSE: "배출자 응답 없음", CONFIRMED_BY_PHONE: "배출자가 전화로 확인함" },
  "dispatch.approve": { VERIFIED_BY_PHONE: "전화로 확인함", EVIDENCE_SUFFICIENT: "증빙으로 확인함", LOCATION_ERROR: "위치 오차로 판단함" },
  "dispatch.requestRework": { PHOTO_MISSING: "하차 사진 필요", TICKET_MISSING: "계량표 필요", LOCATION_CHECK: "위치 다시 확인 필요" },
  "settlement.dispute": { WRONG_AMOUNT: "금액이 다름", NOT_RECEIVED: "입금되지 않음", WRONG_QUANTITY: "물량이 다름" },
  "settlement.resolve": { AMOUNT_CORRECTED: "금액을 바로잡음", PAYMENT_VOIDED: "지급 기록을 취소함", NO_GROUND: "근거가 확인되지 않음" },
  "account.changeForOrg": { ORG_REQUEST: "소속 업체 요청", ACCOUNT_CLOSED: "기존 계좌 해지" },
  "account.reject": { OWNER_MISMATCH: "예금주가 다름", UNREADABLE: "계좌를 확인할 수 없음" },
  "member.reject": { DOCUMENT_MISSING: "서류 부족", NOT_ELIGIBLE: "운반 자격을 확인할 수 없음" },
} as const;

export type ReasonKey = keyof typeof REASONS;

/** 한 역할만 고를 수 있는 사유 */
const ONLY: Record<string, string> = { "dispatch.cancel/ADMIN_DECISION": "admin" };

export const reasonLabel = (action: string, reason: string): string | undefined =>
  Object.hasOwn(REASONS, action) ? (REASONS[action as ReasonKey] as Record<string, string>)[reason] : undefined;

export function reasonsFor(action: string, role: string): Record<string, string> {
  const reasons: Record<string, string> = Object.hasOwn(REASONS, action) ? REASONS[action as ReasonKey] : {};
  return Object.fromEntries(Object.entries(reasons).filter(([reason]) => (ONLY[`${action}/${reason}`] ?? role) === role));
}

export const isKnownReason = (action: string, reason: string, role: string) => Object.hasOwn(reasonsFor(action, role), reason);
