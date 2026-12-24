import { expect, test, type FrameLocator } from "@playwright/test";
import { createOrder, expectAccount, openBoard } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
});

async function switchTo(pane: FrameLocator, name: string) {
  await pane.getByRole("combobox", { name: "계정" }).selectOption({ label: name });
  await expect(pane.getByRole("region", { name: "받은 제안" })).toBeVisible();
  await expectAccount(pane, name);
}

test("시나리오 2: 거절하고, 수락했다가 차량 고장으로 취소하면, 다른 기사가 새 제안을 수락한다", async ({ page }) => {
  const [shipper, driver, admin] = (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
  const id = await createOrder(page.request);
  await shipper.getByRole("link", { name: `주문 ${id}번 보기` }).click();
  await admin.getByRole("link", { name: "주문", exact: true }).click();
  await admin.getByRole("link", { name: `주문 ${id}번 보기` }).click();
  const offers = driver.getByRole("region", { name: "받은 제안" });

  // 기사 01이 거절한다.
  await offers.getByRole("button", { name: "거절" }).click();
  await offers.getByLabel("사유(선택)").selectOption({ label: "거리가 멂" });
  await offers.getByRole("button", { name: "거절 확정" }).click();
  await expect(offers).toContainText("0건");
  await expect(admin.getByRole("region", { name: "보낸 제안" })).toContainText("기사 01 · 1차 · 거리가 멂");
  await expect(shipper.getByTestId("order-status")).toHaveText("모집 중");

  // 기사 02가 수락했다가 취소한다. 사유를 골라야 취소할 수 있다.
  await switchTo(driver, "기사 02");
  await offers.getByRole("button", { name: "수락" }).click();
  await expect(shipper.getByTestId("order-status")).toHaveText("모집 마감");
  await driver.getByRole("link", { name: "작업 내용 보기" }).click();
  await driver.getByRole("button", { name: "배차 취소" }).click();
  const confirm = driver.getByRole("button", { name: "배차 취소 확정" });
  await expect(confirm).toBeDisabled();
  await expect(driver.getByLabel("사유")).not.toContainText("관리자 조정");
  await driver.getByLabel("사유").selectOption({ label: "차량 고장" });
  await confirm.click();
  await expect(driver.getByTestId("dispatch-status")).toHaveText("배차 취소");
  await expect(shipper.getByTestId("order-status")).toHaveText("모집 중");

  // 거절한 01과 취소한 02에게는 다시 제안하지 않고, 03은 새 제안을 받는다.
  for (const name of ["기사 01", "기사 02"]) {
    await switchTo(driver, name);
    await expect(offers).toContainText("0건");
  }
  await switchTo(driver, "기사 03");
  await expect(offers).toContainText("1건");
  await offers.getByRole("button", { name: "수락" }).click();
  await expect(shipper.getByTestId("dispatch-status")).toHaveText(["배차 취소", "배차 확정"]);
  await expect(shipper.getByRole("region", { name: "배차 현황" })).toContainText("취소된 기사 02의 배차를 대신함");
  await expect(admin.getByTestId("order-status")).toHaveText("모집 마감");
  await expect(admin.getByRole("region", { name: "보낸 제안" })).toContainText("기사 03 · 2차");

  await shipper.getByRole("link", { name: /^알림/ }).click();
  await expect(shipper.getByRole("list", { name: "알림 목록" }).getByRole("listitem")).toHaveCount(3);
});
