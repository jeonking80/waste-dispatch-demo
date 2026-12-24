import { expect, test, type FrameLocator } from "@playwright/test";
import { command, createOrder, openBoard } from "./helpers";

test("시나리오 5: 3대 모집에 10명이 동시에 수락하면 3명만 확정되고 7명은 마감된다", async ({ page, playwright, baseURL }) => {
  expect((await page.request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
  const [shipper, driver, admin] = (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
  const id = await createOrder(page.request, { count: 3 });
  await shipper.getByRole("link", { name: `주문 ${id}번 보기` }).click();
  await expect(driver.getByRole("region", { name: "받은 제안" })).toContainText("1건");

  // 기사 10명이 각자 로그인한다. 초기화한 뒤 첫 주문이므로 제안 번호는 기사 번호와 같다.
  const drivers = await Promise.all(
    Array.from({ length: 10 }, async (_, i) => {
      const session = await playwright.request.newContext({ baseURL });
      await session.post("/api/demo/login", { data: { accountId: `driver-${String(i + 1).padStart(2, "0")}` } });
      return session;
    }),
  );
  const answers = await Promise.all(drivers.map((session, i) => command(session, "/api/service/commands/offer.accept", { id: i + 1 })));
  expect(answers.map((a) => a.status()).sort()).toEqual([200, 200, 200, 409, 409, 409, 409, 409, 409, 409]);
  const lost = answers.findIndex((a) => a.status() === 409);

  await expect(shipper.getByTestId("order-status")).toHaveText("모집 마감");
  await expect(shipper.getByTestId("dispatch-status")).toHaveText(["배차 확정", "배차 확정", "배차 확정"]);
  await admin.getByRole("link", { name: "주문", exact: true }).click();
  await admin.getByRole("link", { name: `주문 ${id}번 보기` }).click();
  const sent = admin.getByRole("region", { name: "보낸 제안" }).getByTestId("offer-status");
  await expect(sent.filter({ hasText: /^수락$/ })).toHaveCount(3);
  await expect(sent.filter({ hasText: "제안 마감" })).toHaveCount(7);

  // 놓친 기사의 화면에는 '제안 마감'으로 보인다.
  await driver.getByRole("combobox", { name: "계정" }).selectOption({ label: `기사 ${String(lost + 1).padStart(2, "0")}` });
  await expect(driver.getByRole("region", { name: "마감된 제안" })).toContainText("제안 마감");
  await Promise.all(drivers.map((session) => session.dispose()));
});
