import { expect, test, type FrameLocator } from "@playwright/test";
import { command, createOrder, openBoard } from "./helpers";

test("답을 기다리던 기사가 같은 시간의 다른 주문을 맡으면 관제에 바로 배차 지연이 뜬다", async ({ page }) => {
  expect((await page.request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
  const [, , admin] = (await openBoard(page)) as [FrameLocator, FrameLocator, FrameLocator];
  const delayed = admin.getByRole("region", { name: "배차 지연" });
  // 2권역에서 폐목재를 맡는 기사는 03뿐이다.
  await createOrder(page.request, { loadingSiteId: "loading-02", wasteType: "WOOD" });
  await createOrder(page.request);
  await expect(delayed).toContainText("0건");
  await page.request.post("/api/demo/login", { data: { accountId: "driver-03" } });
  // 제안 1은 주문 1의 것이고, 주문 2의 제안은 기사 01부터 차례로 2, 3, 4번이다.
  expect((await command(page.request, "/api/service/commands/offer.accept", { id: 4 })).status()).toBe(200);
  await expect(delayed).toContainText("1건");
  await expect(delayed.getByRole("link", { name: "주문 1번 보기" })).toBeVisible();
});

test("배출자 칸이 300px 안팎으로 좁아도 배지와 계정 선택이 겹치지 않는다", async ({ page }) => {
  await openBoard(page);
  await page.goto("/pane/1");
  const badge = page.getByText("가상 데이터로 만든 시연용", { exact: true });
  const account = page.getByRole("combobox", { name: "계정" });
  for (const width of [280, 290, 339, 340, 360, 640, 740, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    const [b, a] = [(await badge.boundingBox())!, (await account.boundingBox())!];
    expect(b.x + b.width, `${width}px`).toBeLessThan(a.x);
    expect(a.width, `${width}px`).toBeGreaterThan(90);
    expect(a.x + a.width, `${width}px`).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBe(width);
  }
});

test("파비콘이 있고, 화면을 여는 동안 찾지 못한 파일이 없다", async ({ page }) => {
  const missing: string[] = [];
  page.on("response", (r) => void (r.status() === 404 && missing.push(r.url())));
  const icon = await page.request.get("/favicon.ico");
  expect([icon.status(), icon.headers()["content-type"]]).toEqual([200, "image/x-icon"]);
  await page.goto("/demo");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /^\/favicon\.ico/);
  await page.goto("/pane/1/login");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(missing).toEqual([]);
});
