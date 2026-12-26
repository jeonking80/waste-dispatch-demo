import { expect, test, type Page } from "@playwright/test";
import { command } from "./helpers";

const trace = async (page: Page) => (await (await page.request.get("/api/demo/trace")).json()).entries as { kind: string; actor?: string; httpStatus?: number; path?: string; summary: string }[];
const panel = (page: Page) => page.getByTestId("trace-panel");
const rows = (page: Page) => panel(page).getByRole("list", { name: "트레이스 목록" }).locator("> li[data-kind]");
const pane = (page: Page, title: string) => page.frameLocator(`iframe[title="${title}"]`);

async function open(page: Page, id: number) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/demo");
  await page.getByRole("radio", { name: `${id}. ` }).check();
  await page.getByRole("button", { name: /^시나리오 (다시 )?시작$/ }).click();
  await expect(page.getByRole("status")).toContainText("시작했습니다");
}

test("버튼을 누르면 서버가 한 일이 패널에 나타나고, 자막이 다음 순서로 넘어가며, 바뀐 칸에만 표시가 켜진다", async ({ page }) => {
  await open(page, 1);
  const caption = page.getByTestId("studio-caption");
  await expect(caption).toContainText("1/7 배출자");
  await expect(rows(page)).toHaveCount(1); // 준비한 내용 없이 초기화 알림만 있다.
  await expect(pane(page, "기사").getByRole("region", { name: "받은 제안", exact: true })).toBeVisible();

  await pane(page, "배출자").getByRole("button", { name: "주문 등록" }).click();
  await expect(page.getByTestId("live-2")).toBeVisible();
  await expect(caption).toContainText("2/7 기사");
  await expect(page.getByTestId("live-2")).toHaveCount(0);
  await pane(page, "기사").getByRole("region", { name: "받은 제안", exact: true }).getByRole("button", { name: "수락" }).first().click();
  await expect(caption).toContainText("3/7 기사");

  await expect(rows(page).first()).toContainText("API 200");
  await expect(rows(page).first()).toContainText("POST /api/service/commands/offer.accept");
  const db = rows(page).filter({ hasText: "남은 대수 1→0 · 배차 확정" });
  for (const text of ["DB TX·LOCK", "기사 01 · driver", "PENDING → ACCEPTED", "orders FOR NO KEY UPDATE", "vehicles FOR UPDATE", "TX COMMIT"]) await expect(db).toContainText(text);
  await expect(rows(page).filter({ hasText: "SSE 전파" }).first()).toContainText("연결된 화면 3개 · ID만 전송 → 각 화면 권한별 재조회");

  // 비우면 서버의 기록도 사라진다.
  await panel(page).getByRole("button", { name: "비우기" }).click();
  await expect(rows(page)).toHaveCount(0);
  expect(await trace(page)).toEqual([]);
});

test("막힌 요청의 실제 응답 상태가 남고, 종류별로 거를 수 있다", async ({ page }) => {
  await open(page, 5);
  const offers = pane(page, "기사").getByRole("region", { name: "받은 제안", exact: true });
  await expect(offers).toBeVisible();
  await page.getByRole("button", { name: "10명이 동시에 수락" }).click();
  await expect(rows(page).filter({ hasText: "동시 10요청 → 확정 3건(200) · 차단 7건(409 ALREADY_HANDLED) · 교착 0건" })).toHaveCount(1);

  // 배출자가 제안을 수락하거나, 빈 주문을 보내거나, 로그인 없이 부른다.
  expect((await command(page.request, "/pane/1/api/service/commands/offer.accept", { id: 1 })).status()).toBe(403);
  expect((await command(page.request, "/pane/1/api/service/commands/order.create", {})).status()).toBe(422);
  expect((await command(page.request, "/api/admin/commands/dispatch.approve", { id: 1 })).status()).toBe(401);
  // 없앤 명령은 관리자로 불러도 없는 주소다.
  expect((await command(page.request, "/pane/3/api/admin/commands/dispatch.settle", { id: 1 })).status()).toBe(404);
  const entries = await trace(page);
  for (const [status, actor] of [[403, "A건설(가상) · shipper"], [422, "A건설(가상) · shipper"], [401, undefined]] as const) {
    expect(entries.filter((e) => e.kind === "api" && e.httpStatus === status && e.actor === actor), String(status)).toHaveLength(1);
  }
  await expect(rows(page).filter({ hasText: "403 FORBIDDEN" })).toHaveCount(1);

  const kinds = () => rows(page).evaluateAll((items) => [...new Set(items.map((li) => li.getAttribute("data-kind")))].sort());
  for (const [name, expected] of [["DB·잠금", ["db", "rush"]], ["에러·차단", ["api", "guard", "rush"]], ["SSE", ["sse"]]] as const) {
    await panel(page).getByRole("button", { name, exact: true }).click();
    expect(await kinds(), name).toEqual(expected);
  }
  await expect(rows(page).filter({ hasText: "API 200" })).toHaveCount(0);
});

test("촬영 모드에서는 1920×1080 한 화면에 모두 들어가고, 장면을 바꿔도 칸을 다시 불러오지 않는다", async ({ page }) => {
  await open(page, 1);
  await expect(page.getByRole("list", { name: "진행 순서" })).toBeVisible();
  await page.getByTestId("recording-mode").click();
  await expect(page.getByRole("list", { name: "진행 순서" })).toHaveCount(0);
  await expect(page.getByTestId("studio-caption")).toBeVisible();
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([1920, 1080]);

  const box = async (title: string) => (await page.locator(`iframe[title="${title}"]`).boundingBox())!;
  expect((await box("기사")).width).toBe(360);
  for (const title of ["배출자", "기사", "관리자"]) expect((await box(title)).height, title).toBeGreaterThan(600);
  const bottom = (await panel(page).boundingBox())!;
  expect(bottom.y + bottom.height).toBe(1080);

  const driver = pane(page, "기사");
  await driver.locator("body").evaluate((body) => body.setAttribute("data-kept", "yes"));
  for (const [view, title] of [["driver", "기사"], ["shipper", "배출자"], ["admin", "관리자"]] as const) {
    await page.getByTestId(`studio-view-${view}`).click();
    for (const other of ["배출자", "기사", "관리자"]) await expect(page.locator(`iframe[title="${other}"]`)).toBeVisible({ visible: other === title });
    expect(await page.evaluate(() => document.documentElement.scrollHeight), view).toBe(1080);
  }
  expect((await box("관리자")).width).toBeGreaterThan(1800);
  await page.getByTestId("studio-view-all").click();
  await expect(driver.locator("body")).toHaveAttribute("data-kept", "yes");

  // 버튼이 하나 더 있는 시나리오 5에서도 위쪽 막대는 한 줄이라 촬영 중에 화면이 밀리지 않는다.
  const top = async () => (await page.getByTestId("studio-caption").boundingBox())!.y;
  const before = await top();
  await page.getByRole("radio", { name: "5. " }).check();
  await page.getByRole("button", { name: "시나리오 시작" }).click();
  await expect(page.getByRole("button", { name: "10명이 동시에 수락" })).toBeVisible();
  expect(await top()).toBe(before);
  // 글꼴이 더 넓은 컴퓨터에서도 그대로다.
  await page.addStyleTag({ content: "main { letter-spacing: 0.12em }" });
  expect(await top()).toBe(before);
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([1920, 1080]);
  await expect(page.getByTestId("recording-mode")).toBeInViewport({ ratio: 1 });

  await panel(page).getByRole("button", { name: "접기" }).click();
  await expect(rows(page)).toHaveCount(0);
  await panel(page).getByRole("button", { name: "펼치기" }).click();
  await expect(rows(page).first()).toBeVisible();
});

test("좁은 화면에서도 칸이 충분히 높고 패널이 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/demo");
  expect((await page.locator('iframe[title="배출자"]').boundingBox())!.height).toBe(592);
  await expect(panel(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
