/** 상태 값과 화면에 보이는 이름. 설계안 2-3 */
export const STATUS_LABELS = {
  order: { OPEN: "모집 중", CLOSED: "모집 마감", DONE: "종료", CANCELLED: "취소" },
  offer: { PENDING: "제안 대기", ACCEPTED: "수락", DECLINED: "거절", CLOSED: "제안 마감" },
  dispatch: {
    CONFIRMED: "배차 확정",
    IN_PROGRESS: "운행 중",
    REPORTED: "확인 대기",
    NEEDS_REVIEW: "확인 필요",
    REWORK: "보완 요청",
    VERIFIED: "확인 완료",
    SETTLED: "정산 확정",
    CANCELLED: "배차 취소",
  },
  settlement: { UNPAID: "지급 대기", PARTIAL: "일부 지급", AWAITING_RECEIPT: "수령 확인 대기", COMPLETED: "정산 완료" },
} as const;

export type Entity = keyof typeof STATUS_LABELS;
export type Status<E extends Entity = Entity> = E extends Entity ? keyof (typeof STATUS_LABELS)[E] : never;

export const statusesOf = (entity: Entity) => Object.keys(STATUS_LABELS[entity]) as Status[];

/** 모집이 마감된 이유. 정원이 차서 마감된 주문만 다시 열 수 있다. */
export type CloseReason = "FULL" | "MANUAL" | "EXPIRED";
