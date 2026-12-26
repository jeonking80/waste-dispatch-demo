import { expect, test, type Page } from "@playwright/test";
import { command, createOrder } from "./helpers";

const login = async (page: Page, accountId: string) => expect((await page.request.post("/api/demo/login", { data: { accountId } })).status()).toBe(200);
const menu = (page: Page) => page.getByRole("navigation", { name: "메뉴" });
const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test("관제 메뉴는 넓으면 왼쪽, 좁으면 위쪽에 놓이고, 대기 건수는 이름을 바꾸지 않은 채 바로 바뀐다", async ({ page }) => {
  expect((await page.request.post("/api/demo/reset")).status()).toBe(200);
  await login(page, "admin-01");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/members");
  for (const name of ["관제", "주문", "검수", "정산", "회원", "기록"]) await expect(menu(page).getByRole("link", { name, exact: true })).toBeVisible();
  await expect(menu(page).getByRole("link")).toHaveText(["관제", "주문1", "검수1", "정산2", "회원2", "기록"]);
  await expect(menu(page).getByRole("link", { name: "회원", exact: true })).toHaveAttribute("aria-current", "page");
  const box = async () => (await menu(page).boundingBox())!;
  expect((await box()).x + (await box()).width).toBeLessThanOrEqual(240);
  expect((await page.getByRole("heading", { level: 1 }).boundingBox())!.x).toBeGreaterThanOrEqual(240);

  await page.getByRole("button", { name: "회원 승인" }).click();
  await expect(menu(page).getByRole("link", { name: "회원", exact: true })).toHaveText("회원1");

  await page.setViewportSize({ width: 360, height: 740 });
  expect((await box()).y + (await box()).height).toBeLessThanOrEqual((await page.getByRole("heading", { level: 1 }).boundingBox())!.y);
  expect(await width(page)).toBe(360);
});

test("기사 앱은 넓은 화면에서도 휴대폰 폭이고, 홈 타일의 숫자는 각 화면과 같다", async ({ page }) => {
  expect((await page.request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
  await page.request.post("/pane/1/api/demo/login", { data: { accountId: "shipper-a" } });
  await login(page, "driver-01");
  await createOrder(page.request);
  await createOrder(page.request, { slot: 2 });
  expect((await command(page.request, "/api/service/commands/offer.accept", { id: 1 })).status()).toBe(200);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const main = (await page.getByRole("main").boundingBox())!;
  expect(main.width).toBeLessThanOrEqual(430);
  expect(Math.abs(main.x + main.width / 2 - 720)).toBeLessThan(10);

  const tile = (name: string) => page.getByRole("main").locator("a").filter({ hasText: name });
  await expect(tile("받은 제안")).toContainText("1건");
  await expect(tile("내 배차")).toContainText("1건");
  await expect(tile("받을 정산")).toContainText("0원");
  // 타일과 아래 메뉴가 같은 곳으로 가도 화면 낭독기에는 한 번만 나온다.
  for (const name of ["내 배차", "받을 정산", "내 정보"]) await expect(page.getByRole("link", { name })).toHaveCount(1);
  await tile("내 배차").click();
  await expect(page.getByRole("heading", { level: 1, name: "내 배차" })).toBeVisible();
  await page.getByRole("link", { name: "작업 내용 보기" }).click();
  await expect(page.getByRole("list", { name: "진행 단계" }).locator("[aria-current=step]")).toHaveText(/배차 확정/);
  await page.getByRole("button", { name: "운행 시작" }).click();
  await expect(page.getByRole("list", { name: "진행 단계" }).locator("[aria-current=step]")).toHaveText(/운행 중/);
  await page.getByRole("link", { name: "뒤로" }).click();
  await expect(page.getByRole("region", { name: "받은 제안" })).toBeVisible();
});

test("주문 요약은 입력하는 대로 바뀌고, 볼 수 없는 주문에서도 메뉴는 남는다", async ({ page }) => {
  await login(page, "shipper-a");
  await page.goto("/orders/new");
  const summary = page.getByRole("complementary", { name: "주문 요약" });
  await expect(summary).toContainText("250,000원 × 1대");
  await page.getByLabel("필요 대수").fill("3");
  await page.getByLabel("1대당 운송료(원)").fill("300000");
  await page.getByLabel("톤수").selectOption({ label: "25톤" });
  await expect(summary).toContainText("300,000원 × 3대");
  await expect(summary).toContainText("900,000원");
  await expect(summary).toContainText("25톤");

  expect((await page.goto("/orders/999"))!.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "찾을 수 없습니다" })).toBeVisible();
  await menu(page).getByRole("link", { name: "내 주문" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "내 주문" })).toBeVisible();
});
