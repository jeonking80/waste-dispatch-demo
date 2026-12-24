import { expect, test, type FrameLocator } from "@playwright/test";
import { command, createOrder, openBoard } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
});

test("모두 거절하면 관제에 배차 지연이 뜨고, 관리자가 지정한 기사가 수락하면 확정된다", async ({ page }) => {
  const [, driver, admin] = (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
  const delayed = admin.getByRole("region", { name: "배차 지연" });
  await expect(delayed).toContainText("0건");
  // 2권역에서 폐목재를 맡는 기사는 03뿐이다.
  await createOrder(page.request, { loadingSiteId: "loading-02", wasteType: "WOOD" });
  await page.request.post("/api/demo/login", { data: { accountId: "driver-03" } });
  expect((await command(page.request, "/api/service/commands/offer.decline", { id: 1 })).status()).toBe(200);
  await expect(delayed).toContainText("1건");

  await delayed.getByRole("link", { name: "주문 1번 보기" }).click();
  const nominate = admin.getByRole("region", { name: "기사 지정" });
  await expect(nominate.getByLabel("기사")).toContainText("기사 03 · 1권역, 2권역 · 거절함");
  await nominate.getByLabel("기사").selectOption({ label: "기사 07 · 1권역, 3권역" });
  await nominate.getByRole("button", { name: "이 기사에게 제안" }).click();
  await expect(admin.getByRole("region", { name: "보낸 제안" })).toContainText("기사 07");

  await driver.getByRole("combobox", { name: "계정" }).selectOption({ label: "기사 07" });
  await driver.getByRole("region", { name: "받은 제안" }).getByRole("button", { name: "수락" }).click();
  await expect(admin.getByTestId("order-status")).toHaveText("모집 마감");
  await expect(nominate).toHaveCount(0);
});

test("관리자가 전화로 받은 주문을 대신 등록하고 취소하면 배출자와 기사에게 알린다", async ({ page }) => {
  const [shipper, driver, admin] = (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
  await admin.getByRole("link", { name: "주문", exact: true }).click();
  await admin.getByText("전화 대행 등록").click();
  await admin.getByLabel("상차지").selectOption({ label: "A건설(가상) · 상차 현장 01(가상) · 1권역" });
  await admin.getByLabel("운행 날짜").fill("2099-01-05");
  await admin.getByRole("button", { name: "주문 등록" }).click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("주문 1번");
  await expect(admin.getByText("전화 대행", { exact: true })).toBeVisible();
  await driver.getByRole("region", { name: "받은 제안" }).getByRole("button", { name: "수락" }).click();

  await admin.getByRole("button", { name: "주문 취소" }).click();
  await admin.getByLabel("사유").selectOption({ label: "공사 일정 변경" });
  await admin.getByRole("button", { name: "주문 취소 확정" }).click();
  await expect(admin.getByTestId("order-status")).toHaveText("취소");
  await expect(admin.getByTestId("dispatch-status")).toHaveText("배차 취소");

  const unread = shipper.getByRole("link", { name: "알림 3건 읽지 않음" });
  await unread.click();
  await expect(shipper.getByRole("list", { name: "알림 목록" })).toContainText("관리자가 주문을 취소했습니다.");
  await shipper.getByRole("button", { name: "모두 읽음으로 표시" }).click();
  await expect(shipper.getByRole("link", { name: "알림", exact: true })).toBeVisible();
  await driver.getByRole("link", { name: /^알림/ }).click();
  await expect(driver.getByRole("list", { name: "알림 목록" })).toContainText("주문이 취소되어 배차도 취소됐습니다.");
});

test("배출자가 모집을 마감하면 남은 제안이 사라지고, 휴무인 기사는 새 제안을 받지 않는다", async ({ page }) => {
  const [shipper, driver] = (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
  await createOrder(page.request, { count: 2 });
  const offers = driver.getByRole("region", { name: "받은 제안" });
  await expect(offers).toContainText("1건");
  await shipper.getByRole("link", { name: "주문 1번 보기" }).click();
  await shipper.getByRole("button", { name: "모집 마감" }).click();
  await shipper.getByRole("button", { name: "모집 마감 확정" }).click();
  await expect(shipper.getByTestId("order-status")).toHaveText("종료");
  await expect(offers).toContainText("0건");

  await driver.getByRole("link", { name: "내 정보" }).click();
  await driver.getByRole("button", { name: "휴무 시작" }).click();
  await expect(driver.getByText("휴무 중입니다.")).toBeVisible();
  await createOrder(page.request, { slot: 2 });
  await driver.getByRole("link", { name: "홈" }).click();
  await expect(driver.getByRole("region", { name: "마감된 제안" })).toContainText("1건");
  await expect(offers).toContainText("0건");
});

test("새 화면도 360px 폭에서 옆으로 넘치지 않는다", async ({ page }) => {
  await openBoard(page);
  await createOrder(page.request, { count: 2 });
  await createOrder(page.request, { slot: 2 });
  await command(page.request, "/pane/2/api/service/commands/offer.accept", { id: 1 });
  await page.goto("/pane/2");
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async (path: string) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(360);
  };
  for (const path of ["/pane/2/notifications", "/pane/2/me", "/pane/3/admin", "/pane/3/admin/orders", "/pane/3/admin/orders/1", "/pane/2"]) await fits(path);
  await page.getByRole("button", { name: "거절" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
