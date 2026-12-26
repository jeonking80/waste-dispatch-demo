import { expect, test, type FrameLocator, type Page } from "@playwright/test";
import { command, createOrder, openBoard } from "./helpers";

const NORMAL = { id: 1, location: "ARRIVED", evidence: ["PHOTO", "TICKET"] };
const asDriver = (page: Page, action: string, data: object = { id: 1 }) => command(page.request, `/pane/2/api/service/commands/${action}`, data);

/** 운행 중인 배차 1건을 만들고 배출자와 관리자는 주문 화면, 기사는 작업 화면을 연다. */
async function startRun(page: Page): Promise<[FrameLocator, FrameLocator, FrameLocator]> {
  expect((await page.request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
  const [shipper, driver, admin] = (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
  await createOrder(page.request);
  for (const action of ["offer.accept", "dispatch.start"]) expect((await asDriver(page, action)).status()).toBe(200);
  await shipper.getByRole("link", { name: "주문 1번 보기" }).click();
  await driver.getByRole("link", { name: "작업 내용 보기" }).click();
  await expect(driver.getByTestId("dispatch-status")).toHaveText("운행 중");
  return [shipper, driver, admin];
}

/** 기사 화면 위쪽의 안내. info는 파란 안내, attention은 노란 주의다. */
async function expectNotice(driver: FrameLocator, tone: "info" | "attention", text: string) {
  const [shown, other] = tone === "info" ? [".bg-active", ".bg-attention"] : [".bg-attention", ".bg-active"];
  await expect(driver.locator(shown, { hasText: text })).toBeVisible();
  await expect(driver.locator(other, { hasText: text })).toHaveCount(0);
}

/** 사유를 고르고 확정한다. */
async function confirm(pane: FrameLocator, label: string, reason: string) {
  await pane.getByRole("button", { name: label, exact: true }).click();
  await pane.getByLabel("사유").selectOption({ label: reason });
  await pane.getByRole("button", { name: `${label} 확정` }).click();
}

test("시나리오 3: 하차지에서 벗어나 보고해도 증빙이 있으면 관리자가 정상 처리하고, 다시 보고하지 않아도 정산이 등록된다", async ({ page }) => {
  const [shipper, driver, admin] = await startRun(page);
  await driver.getByRole("link", { name: "완료 보고" }).click();
  await driver.getByLabel("하차지에서 벗어남 · 1,500m").check();
  await driver.getByLabel("하차 사진").check();
  await driver.getByLabel("계량표").check();
  await expect(driver.getByRole("status")).toContainText("허용 거리(300m)를 벗어났거나 위치 확인에 실패했습니다. 보고는 접수되며");
  await driver.getByRole("button", { name: "완료 보고" }).click();
  for (const pane of [shipper, driver]) await expect(pane.getByTestId("dispatch-status")).toHaveText("확인 필요");
  await expect(shipper.getByRole("button", { name: "완료 확인" })).toHaveCount(0);

  const alert = admin.getByRole("region", { name: "확인 필요" });
  await expect(alert).toContainText("기사 01");
  await alert.getByRole("link", { name: "검수 화면으로" }).click();
  await expect(admin.getByRole("list", { name: "완료 보고" }).getByRole("listitem")).toHaveText([/1차 보고.*1,500m.*허용 거리 300m 밖$/]);
  await confirm(admin, "정상 처리", "위치 오차로 판단함");
  await expect(admin.getByText("확인할 완료 보고가 없습니다.")).toBeVisible();

  for (const pane of [shipper, driver]) {
    await expect(pane.getByTestId("dispatch-status")).toHaveText("정산 등록됨");
    await expect(pane.getByText("정상 처리 · 위치 오차로 판단함").first()).toBeVisible();
    await expect(pane.getByRole("list", { name: "완료 보고" }).getByRole("listitem")).toHaveCount(1);
  }
  await expectNotice(driver, "info", "정상 처리 · 위치 오차로 판단함");
  await expect(driver.getByRole("link", { name: "다시 보고" })).toHaveCount(0);
  await admin.getByRole("link", { name: "정산", exact: true }).click();
  await expect(admin.getByRole("region", { name: "지급·수령 현황" })).toContainText("정산 1번");
});

test("증빙이 빠지면 보고를 보내지 않고 빠진 것을 알려 주며, 모두 고르면 안내가 사라지고 보고된다", async ({ page }) => {
  const [, driver] = await startRun(page);
  const sent: string[] = [];
  page.on("request", (r) => void (r.url().includes("/commands/") && sent.push(r.url().split("/").pop()!)));
  await driver.getByRole("link", { name: "완료 보고" }).click();
  const [status, alert, submit] = [driver.getByRole("status"), driver.locator("form").getByRole("alert"), driver.getByRole("button", { name: "완료 보고" })];
  await expect(status).toHaveText("하차 사진과 계량표를 모두 첨부해야 완료 보고를 제출할 수 있습니다.");
  await expect(alert).toHaveCount(0);
  await submit.click();
  await expect(alert).toHaveText("빠진 증빙: 하차 사진, 계량표. 첨부한 뒤 다시 눌러 주세요.");
  await driver.getByLabel("하차 사진").check();
  await submit.click();
  await expect(alert).toHaveText("빠진 증빙: 계량표. 첨부한 뒤 다시 눌러 주세요.");
  // 위치에 문제가 있어도 증빙 안내가 먼저다.
  await driver.getByLabel("위치 확인 실패").check();
  await expect(status).toContainText("모두 첨부해야");
  await submit.click();
  await expect(alert).toBeVisible();
  expect(sent).toEqual([]);
  await driver.getByLabel("계량표").check();
  await expect(alert).toHaveCount(0);
  await expect(status).toContainText("관리자가 첨부 증빙을 확인해");
  await driver.getByLabel("하차지 도착 · 150m").check();
  await expect(status).toHaveText("보고하면 배출자가 완료를 확인합니다.");
  await submit.click();
  await expect(driver.getByTestId("dispatch-status")).toHaveText("확인 대기");
  expect(sent).toEqual(["dispatch.report"]);
});

test("배출자가 이상을 신고하면 관리자가 보완을 요청하고, 배출자는 기사의 1차와 2차 보고를 견주어 확인한다", async ({ page }) => {
  const [shipper, driver, admin] = await startRun(page);
  await asDriver(page, "dispatch.report", NORMAL);
  await confirm(shipper, "이상 신고", "증빙이 맞지 않음");
  await admin.getByRole("link", { name: "검수", exact: true }).click();
  await expect(admin.getByRole("region", { name: "확인 필요" })).toContainText("이상 신고 · 증빙이 맞지 않음");
  await confirm(admin, "보완 요청", "계량표 필요");
  await expect(admin.getByText("확인할 완료 보고가 없습니다.")).toBeVisible();

  await expectNotice(driver, "attention", "보완 요청 · 계량표 필요");
  await driver.getByRole("link", { name: "다시 보고" }).click();
  await driver.getByLabel("하차 사진").check();
  await driver.getByLabel("계량표").check();
  await driver.getByRole("button", { name: "완료 보고" }).click();
  await expect(driver.getByTestId("dispatch-status")).toHaveText("확인 대기");
  await expect(shipper.getByRole("list", { name: "완료 보고" }).getByRole("listitem")).toHaveText([/1차 보고.*위치와 증빙 정상/, /2차 보고.*위치와 증빙 정상/]);
  await shipper.getByRole("button", { name: "완료 확인" }).click();
  for (const pane of [shipper, driver]) await expect(pane.getByTestId("dispatch-status")).toHaveText("정산 등록됨");
});

test("배출자가 이상을 신고하면 관리자가 정상 처리하고, 응답이 없는 보고는 관리자가 대신 확인한다", async ({ page }) => {
  const [shipper, driver, admin] = await startRun(page);
  await asDriver(page, "dispatch.report", NORMAL);
  await confirm(shipper, "이상 신고", "물량이 다름");
  await expectNotice(driver, "attention", "이상 신고 · 물량이 다름");
  await admin.getByRole("link", { name: "검수", exact: true }).click();
  await expect(admin.getByRole("region", { name: "확인 필요" })).toContainText("이상 신고 · 물량이 다름");
  await confirm(admin, "정상 처리", "증빙으로 확인함");
  await expect(shipper.getByTestId("dispatch-status")).toHaveText("정산 등록됨");

  await createOrder(page.request, { slot: 2 });
  await asDriver(page, "offer.accept", { id: 11 });
  await asDriver(page, "dispatch.start", { id: 2 });
  await asDriver(page, "dispatch.report", { ...NORMAL, id: 2 });
  await admin.getByRole("link", { name: "주문", exact: true }).click();
  await admin.getByRole("link", { name: "주문 2번 보기" }).click();
  await confirm(admin, "대리 확인", "배출자 응답 없음");
  await expect(admin.getByTestId("dispatch-status")).toHaveText("정산 등록됨");
  // 정산 1건 화면은 서비스 웹에만 있으므로 관리자에게는 링크 없이 글자로만 보여 준다.
  await expect(admin.getByText("정산 2번 · 지급 대기")).toBeVisible();
  await expect(admin.getByRole("link", { name: /정산 \d+번 보기/ })).toHaveCount(0);
  await page.locator('iframe[title="기사"]').evaluate((frame: HTMLIFrameElement) => void (frame.src = "/pane/2/orders/2"));
  await expectNotice(driver, "info", "대리 확인 · 배출자 응답 없음");
});

test("관리자가 회수하면 정산하지 않고 다른 기사에게 다시 제안하며, 검수 화면은 360px 폭에서 넘치지 않는다", async ({ page }) => {
  const [shipper, driver, admin] = await startRun(page);
  await asDriver(page, "dispatch.report", { ...NORMAL, location: "FAILED", evidence: [] });
  await admin.getByRole("link", { name: "검수", exact: true }).click();
  await expect(admin.getByRole("list", { name: "완료 보고" })).toContainText("위치 확인 실패, 하차 사진 없음, 계량표 없음");
  await confirm(admin, "회수", "운반 불인정");
  await expect(driver.getByTestId("dispatch-status")).toHaveText("배차 취소");
  await expectNotice(driver, "attention", "회수 · 운반 불인정");
  await expect(shipper.getByTestId("order-status")).toHaveText("모집 중");
  await admin.getByRole("link", { name: "정산", exact: true }).click();
  await expect(admin.getByText("진행 중인 정산이 없습니다.")).toBeVisible();
  await driver.getByRole("combobox", { name: "계정" }).selectOption({ label: "기사 02" });
  await expect(driver.getByRole("region", { name: "받은 제안" })).toContainText("1건");

  for (const [action, data] of [["offer.accept", { id: 11 }], ["dispatch.start", { id: 2 }], ["dispatch.report", { ...NORMAL, id: 2, evidence: [] }]] as const) {
    expect((await asDriver(page, action, data)).status(), action).toBe(200);
  }
  await page.goto("/pane/3/admin/reviews");
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async (path: string) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(360);
  };
  await fits("/pane/3/admin");
  await fits("/pane/2/orders/1");
  await fits("/pane/3/admin/reviews");
  await page.getByRole("button", { name: "회수" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await command(page.request, "/pane/3/api/admin/commands/dispatch.requestRework", { id: 2, reason: "PHOTO_MISSING" });
  await fits("/pane/2/orders/1/report");
});
