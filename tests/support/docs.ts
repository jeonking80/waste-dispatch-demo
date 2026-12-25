import { ROLE_LABELS } from "@/domain/accounts";
import type { Actor, Reach, Role } from "@/domain/actor";
import { PERMISSIONS } from "@/domain/permissions";
import { REASONS, reasonsFor } from "@/domain/reasons";
import { BOARD, SCENARIOS } from "@/domain/scenarios";
import { STATUS_LABELS, type Entity, type Status } from "@/domain/status";
import { ACTIONS, ruleOf } from "@/domain/transitions";

// 코드의 규칙으로 문서를 만든다. 규칙이 바뀌면 시험이 실패하므로 문서가 코드와 어긋나지 않는다.

const NOTICE = "> 이 문서는 코드에서 만든다. 직접 고치지 말고 `npm run docs`로 다시 만든다.";
const ENTITIES: Record<Entity, string> = { order: "주문", offer: "제안", dispatch: "배차", settlement: "정산" };
const ROLES = Object.keys(ROLE_LABELS) as Role[];
const label = (entity: Entity, status: Status | null) => (status ? (STATUS_LABELS[entity] as Record<string, string>)[status]! : "(새로 만듦)");
const roleLabel = (role: Actor["role"]) => (role === "system" ? "시스템" : ROLE_LABELS[role]);
const table = (head: string[], rows: string[][]) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");

function flowOf(entity: Entity): string {
  const actions = ACTIONS.filter((a) => ruleOf(a).entity === entity);
  const arrows = actions
    .filter((a) => !ruleOf(a).keepsStatus && a !== "settlement.resolve")
    .flatMap((a) => ruleOf(a).from.flatMap((from) => ruleOf(a).to.map((to) => `  ${from ?? "[*]"} --> ${to}: ${ruleOf(a).label}`)));
  const rows = actions.map((a) => {
    const { from, to, by, reason, keepsStatus } = ruleOf(a);
    return [
      from.map((s) => label(entity, s)).join(", "),
      (Object.keys(by) as Actor["role"][]).map(roleLabel).join(", "),
      ruleOf(a).label,
      keepsStatus ? "그대로" : a === "settlement.resolve" ? "잔액에 맞춰 다시 계산" : to.map((s) => label(entity, s)).join(" 또는 "),
      reason === "required" ? "필수" : reason === "optional" ? "선택" : "",
    ];
  });
  const names = Object.entries(STATUS_LABELS[entity]).map(([status, name]) => `  state "${name}" as ${status}`);
  return [
    `## ${ENTITIES[entity]}`,
    ["```mermaid", "stateDiagram-v2", ...names, ...arrows, "```"].join("\n"),
    table(["지금 상태", "누가", "행동", "다음 상태", "사유"], rows),
  ].join("\n\n");
}

export const stateFlow = () =>
  [
    "# 상태 흐름",
    NOTICE,
    "규칙은 `src/domain/transitions.ts`에 있다. 화면의 버튼과 서버의 판단이 같은 표를 쓰고, 최종 판단은 서버가 한다. 규칙을 정한 이유는 `docs/00_proposal.md`의 2-3과 2-4에 있다.",
    ...(Object.keys(ENTITIES) as Entity[]).map(flowOf),
    "## 상태를 바꾸지 않는 표시",
    table(
      ["표시", "언제 보이는지"],
      [
        ["배차 지연", "모집 중인 주문에 빈자리가 있는데, 답을 기다리는 제안 가운데 지금 수락할 수 있는 것이 없다. 제안을 받은 기사가 같은 시간의 다른 주문을 맡은 경우도 들어간다"],
        ["연체", "지급 예정일이 지났는데 잔액이 남았다"],
        ["이의 처리 중", "이의를 냈고 관리자가 아직 처리하지 않았다. 처리할 때까지 지급 입력과 수령 확인을 할 수 없다"],
        ["계좌 변경됨", "받는 쪽의 계좌가 바뀐 뒤 지급할 금액이 남았다. 정산이 끝나면 사라진다"],
      ],
    ),
    "## 고를 수 있는 사유",
    table(
      ["행동", "사유"],
      Object.keys(REASONS).map((action) => {
        const everyone = Object.values(REASONS[action as keyof typeof REASONS]) as string[];
        const adminOnly = everyone.filter((r) => !Object.values(reasonsFor(action, "driver")).includes(r));
        return [LABELS[action] ?? ruleOf(action as never).label, everyone.map((r) => (adminOnly.includes(r) ? `${r}(관리자만)` : r)).join(", ")];
      }),
    ),
  ].join("\n\n") + "\n";

const REACH: Record<Reach, string> = { own: "자기 것", payee: "본인이 받는 것", any: "전체", orgPayee: "소속 업체가 받는 것" };
const LABELS: Record<string, string> = {
  "order.view": "주문 보기",
  "order.reassign": "기사 지정(다시 제안)",
  "vehicle.break": "휴무 설정",
  "account.request": "계좌 변경 요청",
  "account.review": "계좌 변경 승인·반려",
  "account.reject": "계좌 변경 반려",
  "account.changeForOrg": "소속 업체 계좌 변경",
  "member.review": "회원 승인·반려",
  "member.reject": "회원 반려",
  "events.view": "활동 기록 보기",
};

export function permissions(): string {
  const cell = (by: Partial<Record<Actor["role"], Reach>>, role: Role) => (by[role] ? REACH[by[role]] : "–");
  const rows = ACTIONS.filter((a) => ROLES.some((r) => ruleOf(a).by[r])).map((a) => [ENTITIES[ruleOf(a).entity], ruleOf(a).label, ...ROLES.map((r) => cell(ruleOf(a).by, r))]);
  const others = Object.entries(PERMISSIONS).map(([name, by]) => ["기타", LABELS[name]!, ...ROLES.map((r) => cell(by, r))]);
  return (
    [
      "# 권한표",
      NOTICE,
      "권한은 `src/domain/transitions.ts`와 `src/domain/permissions.ts`에 있다. 승인되지 않은 기사는 아무 행동도 할 수 없다.",
      table(["대상", "행동", ...ROLES.map((r) => ROLE_LABELS[r])], [...rows, ...others]),
      "- **자기 것**: 배출자는 자기 업체의 주문과 정산, 기사는 본인이 받은 제안과 배차다.\n- **소속 업체가 받는 것**: 업체 로그인이 없으므로 관리자가 대신한다. 소속 기사는 할 수 없다.\n- 서비스 웹의 로그인으로는 관리자 API를 쓸 수 없고, 관리자의 로그인으로는 서비스 웹 API를 쓸 수 없다.\n- 다른 업체의 주문이나 다른 기사의 배차를 열면 없는 화면으로 답한다.",
    ].join("\n\n") + "\n"
  );
}

export const demoGuide = () =>
  [
    "# 시연 순서",
    NOTICE,
    "## 준비",
    [
      "1. `npm run demo`를 실행한다. 설치하고 켠 뒤 브라우저에서 시연 보드를 연다. Node.js 22.13 이상이 필요하다.",
      "2. 시연 보드는 한 창에만 띄운다. 브라우저가 한 주소에 여는 연결 수에 한계가 있어, 여러 창을 띄우면 화면이 늦게 바뀔 수 있다.",
      "3. 시나리오를 고르고 '시나리오 시작'을 누른다. 데이터가 처음 상태로 돌아가고, 세 칸이 아래 계정으로 로그인한다.",
    ].join("\n"),
    table(["칸", "계정"], BOARD.map(({ title, accountId }) => [title, { "shipper-a": "A건설(가상)", "driver-01": "기사 01", "admin-01": "관리자 01" }[accountId]])),
    "시나리오는 서로 이어지지 않는다. 시작할 때마다 데이터를 되돌리므로 어떤 순서로 해도 되고, 중간에 잘못 눌렀으면 다시 시작하면 된다. 좁은 화면에서는 위쪽 단추로 한 칸씩 바꿔 본다. 칸이 보이지 않는 환경에서는 '새 창으로 열기'를 쓴다.",
    ...SCENARIOS.map(({ id, title, ready, steps }) =>
      [`## 시나리오 ${id}. ${title}`, `준비되는 것: ${ready}`, table(["순서", "누가", "할 일"], steps.map(([who, text], i) => [String(i + 1), who, text]))].join("\n\n"),
    ),
    "## 시나리오 밖에서 보여 줄 것",
    table(
      ["보여 줄 것", "여는 곳"],
      [
        ["모든 상태의 샘플 주문 14건", "관리자 '관제', '주문'"],
        ["배차 지연과 기사 지정", "관리자 '회원'에서 기사 12를 승인한 뒤, '관제'의 '배차 지연'에서 주문을 열고 기사 12를 지정한다"],
        ["연체와 계좌 변경됨", "관리자 '정산', 배출자 '지급할 정산'"],
        ["소속 업체의 수령 확인 대행", "관리자 '정산'의 '지급·수령 현황'"],
        ["누가 언제 무엇을 했는지", "관리자 '기록'"],
        ["정산 내역 인쇄", "배출자 '지급할 정산'에서 정산을 열고 '내역 인쇄'"],
      ],
    ),
    "## 알려진 한계",
    [
      "- 샘플 날짜는 데이터를 만든 날이 기준이다. 다음 날 다시 켜면 시연 보드가 초기화를 권한다.",
      "- 완료 보고는 운행 시작 시각 전에도 할 수 있다. 시연을 이어서 하기 위한 것이다. 그래서 일찍 보고하고 '확인 필요'가 된 기사는 관리자가 확인하기 전에 같은 시간대의 다른 주문을 맡을 수 있다.",
      "- 시나리오 5의 '동시에 수락'은 요청 10개를 한꺼번에 보낸다. 시연용 DB(PGlite)는 요청을 하나씩 처리하므로, 실제로 겹쳐 실행될 때도 3명만 확정되는 것은 서버형 PostgreSQL 시험(`npm run verify:pg`)으로 확인한다.",
      "- 로그인, 위치, 증빙, 계좌, 지급은 모두 가상이다. 실제로 보내거나 이체하는 것은 없다.",
    ].join("\n"),
  ].join("\n\n") + "\n";
