# 상태 흐름

> 이 문서는 코드에서 만든다. 직접 고치지 말고 `npm run docs`로 다시 만든다.

규칙은 `src/domain/transitions.ts`에 있다. 화면의 버튼과 서버의 판단이 같은 표를 쓰고, 최종 판단은 서버가 한다. 규칙을 정한 이유는 `docs/00_proposal.md`의 2-3과 2-4에 있다.

## 주문

```mermaid
stateDiagram-v2
  state "모집 중" as OPEN
  state "모집 마감" as CLOSED
  state "종료" as DONE
  state "취소" as CANCELLED
  [*] --> OPEN: 주문 등록
  OPEN --> CLOSED: 정원이 참
  OPEN --> CLOSED: 모집 마감
  OPEN --> CLOSED: 운행 시작 시각 경과
  CLOSED --> OPEN: 다시 모집
  OPEN --> CANCELLED: 주문 취소
  CLOSED --> CANCELLED: 주문 취소
  CLOSED --> DONE: 주문 종료
```

| 지금 상태 | 누가 | 행동 | 다음 상태 | 사유 |
| --- | --- | --- | --- | --- |
| (새로 만듦) | 배출자, 관리자 | 주문 등록 | 모집 중 |  |
| 모집 중 | 시스템 | 정원이 참 | 모집 마감 |  |
| 모집 중 | 배출자, 관리자 | 모집 마감 | 모집 마감 |  |
| 모집 중 | 시스템 | 운행 시작 시각 경과 | 모집 마감 |  |
| 모집 마감 | 시스템 | 다시 모집 | 모집 중 |  |
| 모집 중, 모집 마감 | 배출자, 관리자 | 주문 취소 | 취소 | 필수 |
| 모집 마감 | 시스템 | 주문 종료 | 종료 |  |

## 제안

```mermaid
stateDiagram-v2
  state "제안 대기" as PENDING
  state "수락" as ACCEPTED
  state "거절" as DECLINED
  state "제안 마감" as CLOSED
  PENDING --> ACCEPTED: 수락
  PENDING --> DECLINED: 거절
  PENDING --> CLOSED: 제안 마감
```

| 지금 상태 | 누가 | 행동 | 다음 상태 | 사유 |
| --- | --- | --- | --- | --- |
| 제안 대기 | 기사 | 수락 | 수락 |  |
| 제안 대기 | 기사 | 거절 | 거절 | 선택 |
| 제안 대기 | 시스템 | 제안 마감 | 제안 마감 |  |

## 배차

```mermaid
stateDiagram-v2
  state "배차 확정" as CONFIRMED
  state "운행 중" as IN_PROGRESS
  state "확인 대기" as REPORTED
  state "확인 필요" as NEEDS_REVIEW
  state "보완 요청" as REWORK
  state "확인 완료" as VERIFIED
  state "정산 확정" as SETTLED
  state "배차 취소" as CANCELLED
  CONFIRMED --> IN_PROGRESS: 운행 시작
  CONFIRMED --> CANCELLED: 배차 취소
  CONFIRMED --> CANCELLED: 주문 취소에 따른 취소
  IN_PROGRESS --> CANCELLED: 회수
  NEEDS_REVIEW --> CANCELLED: 회수
  REWORK --> CANCELLED: 회수
  IN_PROGRESS --> REPORTED: 완료 보고
  IN_PROGRESS --> NEEDS_REVIEW: 완료 보고
  REWORK --> REPORTED: 완료 보고
  REWORK --> NEEDS_REVIEW: 완료 보고
  REPORTED --> VERIFIED: 완료 확인
  REPORTED --> NEEDS_REVIEW: 이상 신고
  REPORTED --> VERIFIED: 대리 확인
  NEEDS_REVIEW --> VERIFIED: 정상 처리
  NEEDS_REVIEW --> REWORK: 보완 요청
  VERIFIED --> SETTLED: 정산 확정
```

| 지금 상태 | 누가 | 행동 | 다음 상태 | 사유 |
| --- | --- | --- | --- | --- |
| 배차 확정 | 기사 | 운행 시작 | 운행 중 |  |
| 배차 확정 | 기사, 관리자 | 배차 취소 | 배차 취소 | 필수 |
| 배차 확정 | 시스템 | 주문 취소에 따른 취소 | 배차 취소 |  |
| 운행 중, 확인 필요, 보완 요청 | 관리자 | 회수 | 배차 취소 | 필수 |
| 운행 중, 보완 요청 | 기사 | 완료 보고 | 확인 대기 또는 확인 필요 |  |
| 확인 대기 | 배출자 | 완료 확인 | 확인 완료 |  |
| 확인 대기 | 배출자 | 이상 신고 | 확인 필요 | 필수 |
| 확인 대기 | 관리자 | 대리 확인 | 확인 완료 | 필수 |
| 확인 필요 | 관리자 | 정상 처리 | 확인 완료 | 필수 |
| 확인 필요 | 관리자 | 보완 요청 | 보완 요청 | 필수 |
| 확인 완료 | 관리자 | 정산 확정 | 정산 확정 |  |

## 정산

```mermaid
stateDiagram-v2
  state "지급 대기" as UNPAID
  state "일부 지급" as PARTIAL
  state "수령 확인 대기" as AWAITING_RECEIPT
  state "정산 완료" as COMPLETED
  UNPAID --> PARTIAL: 지급 입력
  UNPAID --> AWAITING_RECEIPT: 지급 입력
  PARTIAL --> PARTIAL: 지급 입력
  PARTIAL --> AWAITING_RECEIPT: 지급 입력
  AWAITING_RECEIPT --> COMPLETED: 수령 확인
```

| 지금 상태 | 누가 | 행동 | 다음 상태 | 사유 |
| --- | --- | --- | --- | --- |
| 지급 대기, 일부 지급 | 배출자 | 지급 입력 | 일부 지급 또는 수령 확인 대기 |  |
| 수령 확인 대기 | 기사, 관리자 | 수령 확인 | 정산 완료 |  |
| 지급 대기, 일부 지급, 수령 확인 대기 | 배출자, 기사, 관리자 | 이의 제기 | 그대로 | 필수 |
| 지급 대기, 일부 지급, 수령 확인 대기 | 관리자 | 이의 처리 | 잔액에 맞춰 다시 계산 | 필수 |

## 상태를 바꾸지 않는 표시

| 표시 | 언제 보이는지 |
| --- | --- |
| 배차 지연 | 모집 중인 주문에 빈자리가 있는데, 답을 기다리는 제안 가운데 지금 수락할 수 있는 것이 없다. 제안을 받은 기사가 같은 시간의 다른 주문을 맡은 경우도 들어간다 |
| 연체 | 지급 예정일이 지났는데 잔액이 남았다 |
| 이의 처리 중 | 이의를 냈고 관리자가 아직 처리하지 않았다. 처리할 때까지 지급 입력과 수령 확인을 할 수 없다 |
| 계좌 변경됨 | 받는 쪽의 계좌가 바뀐 뒤 지급할 금액이 남았다. 정산이 끝나면 사라진다 |

## 고를 수 있는 사유

| 행동 | 사유 |
| --- | --- |
| 주문 취소 | 공사 일정 변경, 잘못 등록함, 운반이 필요 없어짐 |
| 거절 | 일정이 맞지 않음, 거리가 멂, 운송료가 맞지 않음, 기타 |
| 배차 취소 | 차량 고장, 건강 문제, 일정 변경, 관리자 조정(관리자만) |
| 회수 | 운행 중 고장, 사고, 운반 불인정 |
| 이상 신고 | 운반이 확인되지 않음, 물량이 다름, 증빙이 맞지 않음 |
| 대리 확인 | 배출자 응답 없음, 배출자가 전화로 확인함 |
| 정상 처리 | 전화로 확인함, 증빙으로 확인함, 위치 오차로 판단함 |
| 보완 요청 | 하차 사진 필요, 계량표 필요, 위치 다시 확인 필요 |
| 이의 제기 | 금액이 다름, 입금되지 않음, 물량이 다름 |
| 이의 처리 | 금액을 바로잡음, 지급 기록을 취소함, 근거가 확인되지 않음 |
| 소속 업체 계좌 변경 | 소속 업체 요청, 기존 계좌 해지 |
| 계좌 변경 반려 | 예금주가 다름, 계좌를 확인할 수 없음 |
| 회원 반려 | 서류 부족, 운반 자격을 확인할 수 없음 |
