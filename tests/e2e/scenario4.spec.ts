import { expect, test, type FrameLocator, type Page } from "@playwright/test";
import { command, createOrder, expectAccount, openBoard } from "./helpers";

const service = (page: Page, pane: 1 | 2, action: string, data: object) => command(page.request, `/pane/${pane}/api/service/commands/${action}`, data);

/** 완료를 확인해 정산이 등록된 운행 1건을 만든다. offerId는 2번 칸에 로그인한 기사가 받은 제안이다. */
async function settle(page: Page, id: number, offerId: number) {
  await createOrder(page.request);
  for (const [action, data] of [["offer.accept", { id: offerId }], ["dispatch.start", { id }], ["dispatch.report", { id, location: "ARRIVED", evidence: ["PHOTO", "TICKET"] }]] as const) {
    expect((await service(page, 2, action, data)).status(), action).toBe(200);
  }
  expect((await service(page, 1, "dispatch.confirm", { id })).status()).toBe(200);
}

async function start(page: Page): Promise<[FrameLocator, FrameLocator, FrameLocator]> {
  // 칸이 화면보다 길면 스크롤 위치에 따라 기사 칸 아래의 메뉴가 화면 밖에 놓여 누를 수 없다.
  await page.setViewportSize({ width: 1280, height: 900 });
  expect((await page.request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
  return (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
}

const row = (pane: FrameLocator, region: string) => pane.getByRole("region", { name: region, exact: true });

async function dispute(pane: FrameLocator, reason: string, label = "이의 제기") {
  await pane.getByRole("button", { name: label, exact: true }).click();
  await pane.getByLabel("사유").selectOption({ label: reason });
  await pane.getByRole("button", { name: `${label} 확정` }).click();
}

test("시나리오 4: 모두 지급한 뒤 이의를 내면 관리자가 추가 금액을 더하고, 늘어난 잔액을 지급하면 정산이 끝난다", async ({ page }) => {
  const [shipper, driver, manager] = await start(page);
  await settle(page, 1, 1);
  await shipper.getByRole("link", { name: "지급할 정산" }).click();
  await shipper.getByRole("link", { name: "정산 1번 보기" }).click();
  await driver.getByRole("link", { name: "받을 정산" }).click();
  await driver.getByRole("link", { name: "정산 1번 보기" }).click();

  await shipper.getByRole("button", { name: "250,000원 지급 입력" }).click();
  for (const pane of [shipper, driver]) await expect(pane.getByTestId("settlement-status")).toHaveText("수령 확인 대기");
  await expect(driver.getByRole("button", { name: "수령 확인" })).toBeVisible();
  await dispute(driver, "물량이 다름");
  await expect(shipper.getByText("이의 처리 중입니다. 기사 01 · 물량이 다름")).toBeVisible();
  await expect(driver.getByRole("button", { name: "수령 확인" })).toHaveCount(0);

  await manager.getByRole("link", { name: "정산", exact: true }).click();
  const form = manager.getByRole("form", { name: "이의 처리" });
  await form.getByLabel("금액 조정").check();
  await form.getByLabel("조정한 뒤의 정산 금액(원)").fill("270000");
  await expect(form.getByRole("status")).toHaveText("조정 항목 +20,000원을 추가합니다. 남은 금액은 20,000원이 됩니다.");
  await form.getByRole("button", { name: "이의 처리" }).click();
  await expect(manager.getByText("처리할 이의가 없습니다.")).toBeVisible();

  for (const pane of [shipper, driver]) {
    await expect(pane.getByTestId("settlement-status")).toHaveText("일부 지급");
    await expect(row(pane, "정산 내역").getByRole("listitem")).toHaveText(["운송료250,000원", "조정 · 물량이 다름+20,000원"]);
  }
  await shipper.getByRole("button", { name: "20,000원 지급 입력", exact: true }).click();
  await driver.getByRole("button", { name: "수령 확인" }).click();
  for (const pane of [shipper, driver]) await expect(pane.getByTestId("settlement-status")).toHaveText("정산 완료");
  await expect(row(manager, "정산 완료")).toContainText("270,000원");
});

test("일부 지급 뒤 이의를 내면 처리할 때까지 지급이 막히고, 감액한 뒤 잔액을 지급하면 정산이 끝난다", async ({ page }) => {
  const [shipper, driver, manager] = await start(page);
  await settle(page, 1, 1);
  await shipper.getByRole("link", { name: "지급할 정산" }).click();
  await shipper.getByRole("link", { name: "정산 1번 보기" }).click();
  await driver.getByRole("link", { name: "받을 정산" }).click();
  await driver.getByRole("link", { name: "정산 1번 보기" }).click();

  const amount = shipper.getByLabel("지급할 금액(원)");
  await amount.fill("250001");
  await expect(shipper.getByText("잔액보다 많이 지급할 수 없습니다.")).toBeVisible();
  await expect(shipper.getByRole("button", { name: "지급 입력" })).toBeDisabled();
  await amount.fill("100000");
  await expect(shipper.getByText("지급하고 나면 150,000원이 남습니다.")).toBeVisible();
  await shipper.getByRole("button", { name: "100,000원 지급 입력" }).click();
  for (const pane of [shipper, driver]) await expect(pane.getByTestId("settlement-status")).toHaveText("일부 지급");

  await dispute(driver, "물량이 다름");
  await expect(shipper.getByText("이의 처리 중입니다. 기사 01 · 물량이 다름")).toBeVisible();
  await expect(driver.getByRole("button", { name: "이의 제기" })).toHaveCount(0);
  // 화면에서는 입력 칸이 사라지고, 서버도 거부한다.
  await expect(shipper.getByText("이의 처리 중입니다. 관리자가 이의를 처리한 뒤에 지급할 수 있습니다.")).toBeVisible();
  await expect(shipper.getByRole("button", { name: /지급 입력$/ })).toHaveCount(0);
  const refused = await service(page, 1, "settlement.pay", { id: 1, amount: 150_000 });
  expect([refused.status(), (await refused.json()).code]).toEqual([409, "BLOCKED"]);
  await expect(row(manager, "이의")).toContainText("정산 1번 · 기사 01 · 물량이 다름");

  await manager.getByRole("link", { name: "정산", exact: true }).click();
  const form = manager.getByRole("form", { name: "이의 처리" });
  await form.getByLabel("금액 조정").check();
  await form.getByLabel("조정한 뒤의 정산 금액(원)").fill("99999");
  await expect(form.getByRole("status")).toHaveText("이미 지급한 금액보다 적게 조정할 수 없습니다.");
  await expect(form.getByRole("button", { name: "이의 처리" })).toBeDisabled();
  await form.getByLabel("조정한 뒤의 정산 금액(원)").fill("230000");
  await expect(form.getByRole("status")).toHaveText("조정 항목 -20,000원을 추가합니다. 남은 금액은 130,000원이 됩니다.");
  await form.getByRole("button", { name: "이의 처리" }).click();
  await expect(manager.getByText("처리할 이의가 없습니다.")).toBeVisible();

  await expect(row(driver, "정산 내역").getByRole("listitem")).toHaveText(["운송료250,000원", "조정 · 물량이 다름-20,000원"]);
  await expect(shipper.getByText("관리자가 이의를 처리한 뒤에")).toHaveCount(0);
  await shipper.getByRole("button", { name: "130,000원 지급 입력" }).click();
  await driver.getByRole("button", { name: "수령 확인" }).click();
  for (const pane of [shipper, driver]) await expect(pane.getByTestId("settlement-status")).toHaveText("정산 완료");
  await expect(row(manager, "정산 완료")).toContainText("230,000원");
});

test("지급 기록을 취소하면 다시 지급하고, 소속 업체가 받는 정산은 관리자가 대신 처리한다", async ({ page }) => {
  const [shipper, driver, manager] = await start(page);
  await driver.getByRole("combobox", { name: "계정" }).selectOption({ label: "기사 08" });
  await expectAccount(driver, "기사 08");
  await settle(page, 1, 8);
  // 소속 업체가 받는 정산은 기사가 열 수 없으므로 주문 상세에도 정산을 보여 주지 않는다.
  await page.locator('iframe[title="기사"]').evaluate((frame: HTMLIFrameElement) => void (frame.src = "/pane/2/orders/1"));
  await expect(driver.getByTestId("dispatch-status")).toHaveText("정산 등록됨");
  await expect(driver.getByText(/정산 1번/)).toHaveCount(0);
  await driver.getByRole("link", { name: "받을 정산" }).click();
  await expect(driver.getByText("운송료는 소속 업체 가운수(가상)에서 받습니다.")).toBeVisible();
  await expect(row(driver, "미정산")).toContainText("0건");

  await service(page, 1, "settlement.pay", { id: 1, amount: 250_000 });
  await manager.getByRole("link", { name: "정산", exact: true }).click();
  await dispute(manager, "입금되지 않음", "이의 제기 대행");
  const form = manager.getByRole("form", { name: "이의 처리" });
  await form.getByLabel("지급 기록 취소").check();
  await expect(form.getByLabel("취소할 지급")).toContainText("250,000원");
  await form.getByRole("button", { name: "이의 처리" }).click();
  await expect(row(manager, "지급·수령 현황").getByTestId("settlement-status")).toHaveText("지급 대기");

  await shipper.getByRole("link", { name: "지급할 정산" }).click();
  await shipper.getByRole("link", { name: "정산 1번 보기" }).click();
  await expect(row(shipper, "지급 기록")).toContainText("취소됨");
  await shipper.getByRole("button", { name: "250,000원 지급 입력" }).click();
  await manager.getByRole("button", { name: "수령 확인 대행" }).click();
  await expect(shipper.getByTestId("settlement-status")).toHaveText("정산 완료");
  await shipper.getByRole("link", { name: "주문 1번 보기" }).click();
  await expect(shipper.getByTestId("order-status")).toHaveText("종료");
});

test("계좌와 회원 심사 결과가 당사자 화면에 바로 보이고, 바뀐 계좌는 배출자에게 알린다", async ({ page }) => {
  const [shipper, driver, manager] = await start(page);
  await settle(page, 1, 1);
  await shipper.getByRole("link", { name: "지급할 정산" }).click();
  await shipper.getByRole("link", { name: "정산 1번 보기" }).click();
  await driver.getByRole("link", { name: "내 정보" }).click();
  await driver.getByRole("button", { name: "계좌 변경 요청" }).click();
  await driver.getByRole("button", { name: "계좌 변경 요청 확정" }).click();
  await expect(driver.getByText("승인될 때까지는 지금 계좌로 지급됩니다.")).toBeVisible();
  await expect(row(manager, "심사 대기")).toContainText("2건");
  await expect(row(manager, "심사 대기").getByRole("listitem")).toHaveText(["회원 · 기사 12", "계좌 변경 · 기사 01"]);
  await expect(shipper.getByText("계좌 변경됨")).toHaveCount(0);

  await manager.getByRole("link", { name: "회원", exact: true }).click();
  await manager.getByRole("button", { name: "계좌 승인" }).click();
  await expect(shipper.getByText("계좌 변경됨", { exact: true })).toBeVisible();
  await expect(shipper.getByText("받는 쪽의 계좌가 바뀌었습니다. 지급하기 전에 받을 계좌를 확인해 주세요.")).toBeVisible();
  await expect(driver.getByText("가상 계좌 driver-01 (2번째)")).toBeVisible();
  await expect(driver.getByRole("button", { name: "계좌 변경 요청" })).toBeVisible();

  await driver.getByRole("combobox", { name: "계정" }).selectOption({ label: "기사 12" });
  await expectAccount(driver, "기사 12");
  await driver.getByRole("link", { name: "내 정보" }).click();
  await expect(driver.getByText("승인 대기")).toBeVisible();
  await manager.getByRole("button", { name: "회원 승인" }).click();
  await expect(driver.getByText("승인됨")).toBeVisible();
  await driver.getByRole("link", { name: "알림" }).click();
  await expect(driver.getByRole("list", { name: "알림 목록" })).toContainText("가입이 승인됐습니다.");

  await row(manager, "소속 업체 계좌").getByRole("listitem").first().getByRole("button", { name: "계좌 변경 대행" }).click();
  await manager.getByLabel("사유").selectOption({ label: "소속 업체 요청" });
  await manager.getByRole("button", { name: "계좌 변경 대행 확정" }).click();
  await expect(manager.getByText("가상 계좌 carrier-1 (2번째)")).toBeVisible();
});

test("인쇄할 때는 내역만 남고, 새 화면은 360px 폭에서 넘치지 않는다", async ({ page }) => {
  await start(page);
  await settle(page, 1, 1);
  await service(page, 1, "settlement.pay", { id: 1, amount: 100_000 });
  await page.goto("/pane/1/settlements/1");
  await page.evaluate(() => void (window.print = () => void (document.documentElement.dataset.printed = "yes")));
  await page.getByRole("button", { name: "내역 인쇄" }).click();
  expect(await page.evaluate(() => document.documentElement.dataset.printed)).toBe("yes");
  await page.emulateMedia({ media: "print" });
  for (const hidden of [page.getByRole("navigation"), page.getByRole("combobox"), page.getByRole("button"), page.getByRole("link")]) await expect(hidden).toHaveCount(0);
  await expect(page.getByText("가상 데이터로 만든 시연용")).toBeVisible();
  await expect(page.getByRole("region", { name: "지급 기록" })).toContainText("100,000원");
  await page.emulateMedia({ media: "screen" });

  await service(page, 2, "account.request", {});
  await service(page, 2, "settlement.dispute", { id: 1, reason: "WRONG_AMOUNT" });
  await page.setViewportSize({ width: 360, height: 740 });
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  for (const path of ["/pane/1/settlements/1", "/pane/2/settlements", "/pane/2/settlements/1", "/pane/2/me", "/pane/3/admin", "/pane/3/admin/members", "/pane/3/admin/settlements"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await width(), path).toBe(360);
  }
  await page.getByLabel("금액 조정").check();
  await page.getByLabel("조정한 뒤의 정산 금액(원)").fill("230000");
  expect(await width()).toBe(360);
});
