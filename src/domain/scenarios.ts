import type { CommandName } from "./activity";
import type { Pane } from "./pane";

/** 시연 보드의 세 칸과 시나리오를 시작할 때 로그인하는 계정 */
export const BOARD = [
  { pane: "1", title: "배출자", accountId: "shipper-a", home: "/" },
  { pane: "2", title: "기사", accountId: "driver-01", home: "/" },
  { pane: "3", title: "관리자", accountId: "admin-01", home: "/admin" },
] as const satisfies { pane: Pane; title: string; accountId: string; home: string }[];

export type ScenarioId = 1 | 2 | 3 | 4 | 5;
type Who = (typeof BOARD)[number]["title"] | "배출자·기사" | "보드";

export interface Scenario {
  id: ScenarioId;
  title: string;
  /** 시작할 때 미리 만들어 두는 것 */
  ready: string;
  /** 누가, 무엇을, 그때 서버가 처리하는 명령. 보기만 하는 순서에는 명령이 없다. */
  steps: [who: Who, text: string, command?: CommandName][];
}

/** 샘플 주문이 14건, 정산이 5건이라 시나리오에서 새로 만드는 것은 늘 이 번호다. */
export const SCENARIO_ORDER = 15;
export const SCENARIO_SETTLEMENT = 6;

const order = `주문 ${SCENARIO_ORDER}번`;
const settlement = `정산 ${SCENARIO_SETTLEMENT}번`;

/** 시연 시나리오 5개. 설계안 2-9. 시연 보드와 시연 순서 문서가 함께 쓴다. */
export const SCENARIOS: Scenario[] = [
  {
    id: 1,
    title: "정상 한 바퀴",
    ready: "주문 등록 화면을 연다.",
    steps: [
      ["배출자", `조건을 확인하고 '주문 등록'을 누른다. ${order}이 생긴다.`, "order.create"],
      ["기사", "'받은 제안'의 맨 위 제안에서 '수락'을 누른다.", "offer.accept"],
      ["기사", "'작업 내용 보기'를 누르고 '운행 시작'을 누른다.", "dispatch.start"],
      ["기사", "'완료 보고'를 누르고, '하차 사진'과 '계량표'를 고른 뒤 '완료 보고'를 누른다.", "dispatch.report"],
      ["배출자", `'완료 확인'을 누른다. '정산 등록됨'이 되고 ${settlement}(지급 대기)이 생긴다.`, "dispatch.confirm"],
      ["배출자", `'지급할 정산'에서 ${settlement}을 열고 '지급 입력'을 누른다.`, "settlement.pay"],
      ["기사", `'받을 정산'에서 ${settlement}을 열고 '수령 확인'을 누른다. '정산 완료'가 되고 주문도 '종료'된다. 관리자는 지켜보기만 했다.`, "settlement.receive"],
    ],
  },
  {
    id: 2,
    title: "거절과 재배정",
    ready: `내일 운행할 ${order}을 등록해 기사들에게 제안을 보낸다.`,
    steps: [
      ["기사", "기사 01로 맨 위 제안에서 '거절'을 누르고, 사유를 골라 '거절 확정'을 누른다.", "offer.decline"],
      ["기사", "위쪽 '계정'을 기사 02로 바꾸고 맨 위 제안을 '수락'한다. 배출자 칸이 '모집 마감'이 된다.", "offer.accept"],
      ["기사", "'작업 내용 보기'를 누르고, '배차 취소'에서 '차량 고장'을 골라 확정한다. 배출자 칸이 다시 '모집 중'이 된다.", "dispatch.cancel"],
      ["기사", "'계정'을 기사 03으로 바꾸고 맨 위 제안을 '수락'한다. 배출자 칸에 '취소된 기사 02의 배차를 대신함'이 보인다.", "offer.accept"],
    ],
  },
  {
    id: 3,
    title: "위치 이탈과 관리자 검수",
    ready: `기사 01이 ${order}을 운행하고 있다.`,
    steps: [
      ["기사", "'완료 보고'를 누르고 '하차지에서 벗어남', '하차 사진', '계량표'를 고른 뒤 '완료 보고'를 누른다. '확인 필요'가 된다.", "dispatch.report"],
      ["관리자", "기사 01의 보고에서 증빙을 확인하고 '정상 처리'를 누른 뒤, '위치 오차로 판단함'을 골라 확정한다. '정산 등록됨'이 된다.", "dispatch.approve"],
      ["배출자·기사", "기사가 하차지로 돌아가지 않아도 '정산 등록됨'이 되고, '정상 처리 · 위치 오차로 판단함'이 보인다."],
    ],
  },
  {
    id: 4,
    title: "정산 이의와 원장 조정",
    ready: `기사 01이 마친 운행의 ${settlement}(250,000원)을 등록해 둔다.`,
    steps: [
      ["배출자", "등록된 운송료 전액을 '250,000원 지급 입력'을 눌러 지급한다.", "settlement.pay"],
      ["기사", "현장에서 물량이 늘어 '이의 제기'를 누르고, '물량이 다름'을 골라 확정한다. 처리될 때까지 수령을 확인할 수 없다.", "settlement.dispute"],
      ["관리자", `'처리할 이의'의 ${settlement}에서 '금액 조정'을 고르고, 270000을 입력해 '이의 처리'를 누른다.`, "settlement.resolve"],
      ["배출자", "정산 내역에서 조정 항목 +20,000원을 확인하고, '20,000원 지급 입력'을 누른다.", "settlement.pay"],
      ["기사", "'수령 확인'을 누른다. 모두 270,000원으로 '정산 완료'가 된다.", "settlement.receive"],
    ],
  },
  {
    id: 5,
    title: "동시 수락",
    ready: `차량 3대를 모집하는 ${order}을 등록해 기사 10명에게 제안을 보낸다.`,
    steps: [
      ["보드", "'10명이 동시에 수락'을 누른다. 기사 10명이 한꺼번에 수락하고, 먼저 처리된 3명만 확정된다.", "offer.accept"],
      ["배출자", "'모집 마감'과 '배차 확정' 3건이 보인다."],
      ["관리자", "'보낸 제안'에 '수락' 3건과 '제안 마감' 7건이 보인다."],
      ["기사", "기사 01이 확정됐으면 '오늘·예정 운행'에, 놓쳤으면 '마감된 제안'에 보인다."],
    ],
  },
];
