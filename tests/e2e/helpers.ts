import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext, type FrameLocator, type Page } from "@playwright/test";
import { addDays, kstDate } from "../../src/domain/schedule";

export const ACCOUNTS = [
  { title: "배출자", name: "A건설(가상)" },
  { title: "기사", name: "기사 01" },
  { title: "관리자", name: "관리자 01" },
];

export const stats = async (request: APIRequestContext) => (await request.get("/api/demo/stats")).json();
export const expectListeners = (request: APIRequestContext, n: number) => expect.poll(async () => (await stats(request)).listeners).toBe(n);

export async function expectAccount(view: Page | FrameLocator, name: string) {
  await expect(view.getByRole("combobox", { name: "계정" }).locator("option:checked")).toHaveText(name);
}

/** 시연 보드를 열고 세 칸에 각각 로그인한다. */
export async function openBoard(page: Page): Promise<FrameLocator[]> {
  await page.goto("/demo");
  const panes = ACCOUNTS.map(({ title }) => page.frameLocator(`iframe[title="${title}"]`));
  for (const [i, pane] of panes.entries()) {
    await pane.getByRole("button", { name: ACCOUNTS[i]!.name }).click();
    await expect(pane.getByRole("navigation", { name: "메뉴" })).toBeVisible();
    await expectAccount(pane, ACCOUNTS[i]!.name);
  }
  await expectListeners(page.request, 3);
  return panes;
}

export const ORDER = { loadingSiteId: "loading-01", unloadingSiteId: "unloading-01", wasteType: "CONCRETE", tonnage: 15, slot: 1, fare: 250_000, count: 1 };

export const command = (request: APIRequestContext, path: string, data: object) =>
  request.post(path, { data, headers: { "Idempotency-Key": randomUUID() } });

/** 1번 칸의 배출자가 내일 주문을 등록한다. */
export async function createOrder(request: APIRequestContext, values: Partial<typeof ORDER> = {}): Promise<number> {
  const date = addDays(kstDate(new Date()), 1);
  const response = await command(request, "/pane/1/api/service/commands/order.create", { ...ORDER, date, ...values });
  expect(response.status()).toBe(200);
  return (await response.json()).result;
}
