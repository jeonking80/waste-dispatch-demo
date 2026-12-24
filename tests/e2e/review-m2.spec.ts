import { expect, test } from "@playwright/test";
import { nextOpenSlot } from "../../src/domain/schedule";
import { ACCOUNTS, createOrder, expectAccount, expectListeners, openBoard } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
});

test("날짜를 바꿨다가 되돌려도 이미 시작한 시간대가 골라진 채 남지 않는다", async ({ page }) => {
  const [shipper] = await openBoard(page);
  await shipper!.getByRole("link", { name: "주문 등록" }).click();
  const date = shipper!.getByLabel("운행 날짜");
  const slot = shipper!.getByLabel("시간대");
  const first = nextOpenSlot(new Date());
  // 오늘 남은 시간대가 없으면 오늘을 고를 수 없다.
  await expect(date).toHaveAttribute("min", first.date);

  await date.fill("2099-01-01");
  await slot.selectOption({ label: "08–10시" });
  await date.fill(first.date);
  await expect(slot).toHaveValue(String(first.slot));
  await shipper!.getByRole("button", { name: "주문 등록" }).click();
  await expect(shipper!.getByRole("heading", { level: 1 })).toHaveText("주문 1번");
});

test("다른 탭에서 계정을 바꾸면 열려 있던 화면도 새 계정의 변경을 받는다", async ({ page, context }) => {
  const login = (path: string, accountId: string) => page.request.post(`${path}/api/demo/login`, { data: { accountId } });
  await login("", "shipper-a");
  await page.goto("/");
  await expectAccount(page, ACCOUNTS[0]!.name);
  await expectListeners(page.request, 1);

  await login("", "driver-01");
  await login("/pane/1", "shipper-b");
  // 이전 계정(A건설)과 상관없고 새 계정(기사 01)에게는 제안이 가는 주문
  await createOrder(page.request, { loadingSiteId: "loading-03" });
  await expect(page.getByRole("region", { name: "받은 제안" })).toContainText("1건");
  await expectAccount(page, ACCOUNTS[1]!.name);
  await context.close();
});

test("관리자의 없는 주소에서는 관리자 화면으로 돌아간다", async ({ page }) => {
  await openBoard(page);
  const response = await page.goto("/pane/3/admin/nowhere");
  expect(response!.status()).toBe(404);
  await page.getByRole("link", { name: "처음으로" }).click();
  await expect(page).toHaveURL("/pane/3/admin");
  await expect(page.getByRole("heading", { level: 1, name: "관제" })).toBeVisible();
});
