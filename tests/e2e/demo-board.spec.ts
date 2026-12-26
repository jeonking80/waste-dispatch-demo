import { expect, test, type FrameLocator, type Locator, type Page } from "@playwright/test";
import { SCENARIOS } from "../../src/domain/scenarios";
import { COMMANDS } from "../../src/server/commands/catalog";
import { command, expectAccount, stats } from "./helpers";

type Panes = [FrameLocator, FrameLocator, FrameLocator];

const panesOf = (page: Page) => ["배출자", "기사", "관리자"].map((title) => page.frameLocator(`iframe[title="${title}"]`)) as Panes;
const region = (pane: FrameLocator, name: string) => pane.getByRole("region", { name, exact: true });

async function start(page: Page, id: number, narrow = false): Promise<Panes> {
  await page.getByRole("radio", { name: `${id}. ` }).check();
  await expect(page.getByRole("list", { name: "진행 순서" }).getByRole("listitem")).toHaveCount(SCENARIOS[id - 1]!.steps.length);
  await page.getByRole("button", { name: /^시나리오 (다시 )?시작$/ }).click();
  await expect(page.getByRole("status")).toHaveText(`시나리오 ${id}을 시작했습니다. 순서대로 눌러 보세요.`);
  const panes = panesOf(page);
  // 좁은 화면에서는 고른 칸만 보인다.
  for (const [i, name] of ["A건설(가상)", "기사 01", "관리자 01"].slice(0, narrow ? 1 : 3).entries()) await expectAccount(panes[i]!, name);
  return panes;
}

/** 단추를 누르고 사유를 골라 확정한다. */
async function confirm(area: Locator | FrameLocator, label: string, reason: string) {
  await area.getByRole("button", { name: label, exact: true }).click();
  await area.getByLabel("사유").selectOption({ label: reason });
  await area.getByRole("button", { name: `${label} 확정` }).click();
}

async function report(driver: FrameLocator, link: string, away = false) {
  await driver.getByRole("link", { name: link }).click();
  if (away) await driver.getByLabel(/하차지에서 벗어남/).check();
  await driver.getByLabel("하차 사진").check();
  await driver.getByLabel("계량표").check();
  await driver.getByRole("button", { name: "완료 보고" }).click();
}

const topOffer = (driver: FrameLocator) => region(driver, "받은 제안").getByRole("list").last().locator("> li").first();

async function switchDriver(driver: FrameLocator, name: string) {
  await driver.getByRole("combobox", { name: "계정" }).selectOption({ label: name });
  await expect(region(driver, "받은 제안")).toBeVisible();
  await expectAccount(driver, name);
}

test("시연 보드에서 시나리오 5개를 안내 순서대로 이어서 시연한다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");

  await test.step("1. 정상 한 바퀴", async () => {
    const [shipper, driver, admin] = await start(page, 1);
    await shipper.getByRole("button", { name: "주문 등록" }).click();
    await expect(shipper.getByRole("heading", { level: 1 })).toHaveText("주문 15번");
    await expect(region(driver, "받은 제안")).toContainText("2건");
    await topOffer(driver).getByRole("button", { name: "수락" }).click();
    await driver.getByRole("link", { name: "작업 내용 보기" }).click();
    await expect(driver.getByRole("button", { name: "운행 시작" })).toBeVisible();
    await driver.getByRole("button", { name: "운행 시작" }).click();
    await report(driver, "완료 보고");
    await shipper.getByRole("button", { name: "완료 확인" }).click();
    await expect(shipper.getByTestId("dispatch-status")).toHaveText("정산 등록됨");
    await expect(region(admin, "지급·수령 현황")).toContainText("정산 6번");
    await expect(shipper.getByTestId("order-status")).toHaveText("모집 마감");
    await shipper.getByRole("link", { name: "지급할 정산" }).click();
    await shipper.getByRole("link", { name: "정산 6번 보기" }).click();
    await shipper.getByRole("button", { name: /지급 입력$/ }).click();
    await driver.getByRole("link", { name: "받을 정산" }).click();
    await driver.getByRole("link", { name: "정산 6번 보기" }).click();
    await driver.getByRole("button", { name: "수령 확인" }).click();
    for (const pane of [shipper, driver]) await expect(pane.getByTestId("settlement-status")).toHaveText("정산 완료");
    await expect(shipper.getByText("받을 계좌")).toHaveCount(0); // 끝난 정산에는 지금 계좌를 보여 주지 않는다.
    await expect(region(admin, "정산 완료")).toContainText("정산 6번");
    await shipper.getByRole("link", { name: "주문 15번 보기" }).click();
    await expect(shipper.getByTestId("order-status")).toHaveText("종료");
  });

  await test.step("2. 거절과 재배정", async () => {
    const [shipper, driver, admin] = await start(page, 2);
    await confirm(topOffer(driver), "거절", "거리가 멂");
    await expect(region(admin, "보낸 제안")).toContainText("기사 01 · 1차 · 거리가 멂");
    await switchDriver(driver, "기사 02");
    await topOffer(driver).getByRole("button", { name: "수락" }).click();
    await expect(shipper.getByTestId("order-status")).toHaveText("모집 마감");
    await driver.getByRole("link", { name: "작업 내용 보기" }).click();
    await confirm(driver, "배차 취소", "차량 고장");
    await expect(shipper.getByTestId("order-status")).toHaveText("모집 중");
    await switchDriver(driver, "기사 03");
    await topOffer(driver).getByRole("button", { name: "수락" }).click();
    await expect(shipper.getByText("취소된 기사 02의 배차를 대신함")).toBeVisible();
  });

  await test.step("3. 위치 이탈과 관리자 검수", async () => {
    const [shipper, driver, admin] = await start(page, 3);
    await report(driver, "완료 보고", true);
    await expect(driver.getByTestId("dispatch-status")).toHaveText("확인 필요");
    const card = region(admin, "확인 필요").locator("> ul > li").filter({ hasText: "기사 01" });
    await expect(card).toContainText("허용 거리 300m 밖");
    await confirm(card, "정상 처리", "위치 오차로 판단함");
    await expect(card).toHaveCount(0);
    // 보기만 하는 마지막 순서로 자막이 넘어간다.
    await expect(page.getByTestId("studio-caption")).toContainText("3/3 배출자·기사");
    for (const pane of [shipper, driver]) {
      await expect(pane.getByTestId("dispatch-status")).toHaveText("정산 등록됨");
      await expect(pane.getByText("정상 처리 · 위치 오차로 판단함").first()).toBeVisible();
    }
  });

  await test.step("4. 정산 이의와 원장 조정", async () => {
    const [shipper, driver, admin] = await start(page, 4);
    await shipper.getByRole("button", { name: "250,000원 지급 입력" }).click();
    await expect(driver.getByTestId("settlement-status")).toHaveText("수령 확인 대기");
    await confirm(driver, "이의 제기", "물량이 다름");
    await expect(driver.getByRole("button", { name: "수령 확인" })).toHaveCount(0);
    const card = region(admin, "처리할 이의").locator("> ul > li").filter({ hasText: "정산 6번" });
    await card.getByLabel("금액 조정").check();
    await card.getByLabel("조정한 뒤의 정산 금액(원)").fill("270000");
    await card.getByRole("button", { name: "이의 처리" }).click();
    await expect(region(shipper, "정산 내역")).toContainText("+20,000원");
    await shipper.getByRole("button", { name: "20,000원 지급 입력", exact: true }).click();
    await driver.getByRole("button", { name: "수령 확인" }).click();
    for (const pane of [shipper, driver]) await expect(pane.getByTestId("settlement-status")).toHaveText("정산 완료");
    await expect(region(admin, "정산 완료").locator("li").filter({ hasText: "정산 6번" }).first()).toContainText("270,000원");
  });

  await test.step("5. 동시 수락", async () => {
    const [shipper, driver, admin] = await start(page, 5);
    await page.getByRole("button", { name: "10명이 동시에 수락" }).click();
    await expect(page.getByRole("status")).toHaveText("3명이 확정되고 7명은 마감됐습니다.");
    await expect(shipper.getByTestId("order-status")).toHaveText("모집 마감");
    await expect(shipper.getByTestId("dispatch-status")).toHaveText(["배차 확정", "배차 확정", "배차 확정"]);
    const sent = region(admin, "보낸 제안").getByTestId("offer-status");
    await expect(sent.filter({ hasText: /^수락$/ })).toHaveCount(3);
    await expect(sent.filter({ hasText: "제안 마감" })).toHaveCount(7);
    await expect(driver.getByText(/^(제안 마감|배차 확정)$/).first()).toBeVisible();
    await page.getByRole("button", { name: "10명이 동시에 수락" }).click();
    await expect(page.getByRole("status")).toHaveText("답을 기다리는 제안이 없습니다. 시나리오를 다시 시작해 주세요.");
  });
});

test("초기화하면 샘플 주문 14건이 보이고, 승인한 기사를 배차가 늦어지는 주문에 지정할 수 있다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await start(page, 2);
  await page.getByRole("button", { name: "데이터 초기화" }).click();
  await expect(page.getByRole("status")).toHaveText("데이터를 처음 상태로 되돌렸습니다.");
  const [shipper, driver, admin] = panesOf(page);
  await expect(region(shipper, "진행 중 주문")).toBeVisible();
  await expect(region(driver, "받은 제안")).toContainText("1건");
  for (const name of ["확인 필요", "배차 지연", "이의", "연체"]) await expect(region(admin, name).getByRole("heading", { level: 2 }), name).toContainText("1건");
  await expect(region(admin, "심사 대기")).toContainText("2건");

  await admin.getByRole("link", { name: "회원", exact: true }).click();
  await admin.getByRole("button", { name: "회원 승인" }).click();
  await admin.getByRole("link", { name: "관제", exact: true }).click();
  await region(admin, "배차 지연").getByRole("link", { name: /주문 \d+번 보기/ }).click();
  const nominee = region(admin, "기사 지정").getByRole("combobox");
  await nominee.selectOption(await nominee.locator("option", { hasText: "기사 12" }).getAttribute("value"));
  await admin.getByRole("button", { name: "이 기사에게 제안" }).click();
  await switchDriver(driver, "기사 12");
  await topOffer(driver).getByRole("button", { name: "수락" }).click();
  await expect(admin.getByTestId("order-status")).toHaveText("모집 마감");

  // 활동 기록: 종류를 고르고 이전 기록으로 넘어간다.
  await admin.getByRole("link", { name: "기록", exact: true }).click();
  const entries = admin.getByRole("region", { name: "최근 기록" }).getByRole("listitem");
  await expect(entries).toHaveCount(50);
  await expect(entries.first()).toContainText("정원이 참 → 모집 마감");
  await expect(entries.filter({ hasText: "회원 승인 · 기사 12" })).toHaveCount(1);
  await expect(entries.filter({ hasText: /제안 마감 · 기사/ })).toHaveCount(0);
  await admin.getByRole("link", { name: "이전 기록 보기" }).click();
  await expect(admin.getByRole("region", { name: "이전 기록" }).getByRole("listitem").last()).toContainText("주문 등록 → 모집 중");
  await expect(admin.getByRole("link", { name: "이전 기록 보기" })).toHaveCount(0);
  await admin.getByRole("link", { name: "제안", exact: true }).click();
  await expect(entries.filter({ hasText: /제안 마감 · 기사 \d\d/ }).first()).toBeVisible();
  await admin.getByRole("link", { name: "회원·계좌·차량" }).click();
  await expect(entries).toHaveCount(4);
});

test("좁은 화면에서는 한 칸씩 바꿔 보고, 새 화면도 360px 폭에서 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/demo");
  const [shipper, driver] = await start(page, 2, true);
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBe(360);
  await expect(shipper.getByTestId("order-status")).toBeVisible();
  // 칸은 화면보다 좁다. 알림 수가 두 자리여도 메뉴가 잘리지 않는다.
  expect(await shipper.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
  await expect(page.locator('iframe[title="기사"]')).toBeHidden();
  await page.getByRole("button", { name: "기사", exact: true }).click();
  await expect(region(driver, "받은 제안")).toBeVisible();
  await expect(page.locator('iframe[title="배출자"]')).toBeHidden();
  // 칸이 보이지 않는 환경에서는 같은 로그인으로 새 창을 연다.
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "새 창으로 열기" }).locator("visible=true").click()]);
  await expectAccount(popup, "기사 01");
  await popup.close();
  for (const path of ["/pane/3/admin/logs", "/pane/3/admin/logs?kind=offer", "/pane/3/admin", "/pane/3/admin/settlements", "/pane/3/admin/members", "/pane/3/admin/orders", "/pane/3/admin/reviews",
    "/pane/1", "/pane/1/orders", "/pane/1/settlements", "/pane/2", "/pane/2/orders", "/pane/2/settlements", "/pane/2/notifications", "/pane/2/me"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await width(), path).toBe(360);
  }
});

test("화면이 준비되기 전에 누른 버튼과 계정 바꾸기가 무시되지 않는다", async ({ page }) => {
  // 화면은 바로 보이고 스크립트만 늦게 오는 상황
  await page.route("**/*.js*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  const account = page.getByRole("combobox", { name: "계정" });
  await expect(page.getByRole("button", { name: "기사 01" })).toBeVisible();
  // 마우스로 눌러도 닿지 않는다.
  const box = (await account.boundingBox())!;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("select") ?? null, [box.x + 5, box.y + 5])).toBeNull();
  await account.selectOption({ label: "기사 02" });
  await expect(page.getByRole("region", { name: "받은 제안", exact: true })).toBeVisible();
  await expectAccount(page, "기사 02");
});

test("모든 명령과 화면은 맞는 로그인이 있어야 하고, 거부된 요청은 아무것도 남기지 않는다", async ({ page }) => {
  await page.goto("/demo");
  await start(page, 1);
  const { events } = await stats(page.request);
  for (const scope of ["service", "admin"] as const) {
    const wrong = scope === "service" ? "/pane/3" : "/pane/1";
    for (const action of Object.keys(COMMANDS[scope])) {
      for (const pane of [wrong, ""]) expect((await command(page.request, `${pane}/api/${scope}/commands/${action}`, { id: 1 })).status(), `${pane} ${scope} ${action}`).toBe(401);
    }
  }
  for (const path of ["", "/orders", "/orders/1", "/reviews", "/settlements", "/members", "/logs"]) {
    const response = await page.request.get(`/pane/1/admin${path}`, { maxRedirects: 0 });
    expect([response.status(), response.headers().location], path).toEqual([307, "/pane/1/admin/login"]);
  }
  expect((await stats(page.request)).events).toBe(events);
});
