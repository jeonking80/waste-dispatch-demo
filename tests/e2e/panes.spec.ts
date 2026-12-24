import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, createOrder, expectAccount, expectListeners, openBoard } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
});

test.afterEach(async ({ page, context, request }) => {
  await page.close();
  await context.close();
  await expectListeners(request, 0);
});

const setHidden = (page: Page, hidden: boolean) =>
  Promise.all(
    page.frames().slice(1).map((frame) =>
      frame.evaluate((value) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden),
    ),
  );

test("세 칸이 링크 이동과 새로고침 뒤에도 서로 다른 계정을 유지한다", async ({ page }) => {
  const panes = await openBoard(page);
  for (const [i, link] of ["내 주문", "내 배차", "정산"].entries()) {
    await panes[i]!.getByRole("link", { name: link, exact: true }).click();
    await expect(panes[i]!.getByRole("heading", { level: 1, name: link })).toBeVisible();
    await expectAccount(panes[i]!, ACCOUNTS[i]!.name);
  }
  for (const frame of page.frames().slice(1)) {
    expect(new URL(frame.url()).pathname).toMatch(/^\/pane\/[123]\/(orders|admin\/settlements)$/);
    await frame.evaluate(() => location.reload());
  }
  for (const [i, pane] of panes.entries()) await expectAccount(pane, ACCOUNTS[i]!.name);
});

test("칸마다 알림 연결을 연 채로 요청이 몰려도 막히지 않는다", async ({ page }) => {
  const panes = await openBoard(page);
  // 연결이 모자라면 여기서 멈춘다.
  const protocols = await Promise.all(
    page.frames().slice(1).map((frame) =>
      frame.evaluate(async () => {
        const prefix = location.pathname.split("/").slice(0, 3).join("/");
        await Promise.all(Array.from({ length: 20 }, () => fetch(`${prefix}/api/service/me`)));
        return (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).nextHopProtocol;
      }),
    ),
  );
  expect(protocols).toEqual(["http/1.1", "http/1.1", "http/1.1"]);
  // 변경이 잇따라도 마지막 상태까지 모두 반영한다.
  await Promise.all(Array.from({ length: 12 }, () => createOrder(page.request)));
  await expect(panes[0]!.getByRole("region", { name: "진행 중 주문" }).getByRole("heading", { level: 2 })).toContainText("12건");
  await expect(panes[1]!.getByRole("region", { name: "받은 제안" }).getByRole("heading", { level: 2 })).toContainText("12건");
});

test("숨겨진 화면은 연결을 놓아 주고, 다시 보이면 놓친 변경을 받는다", async ({ page }) => {
  const panes = await openBoard(page);
  const offers = panes[1]!.getByRole("region", { name: "받은 제안" });
  await setHidden(page, true);
  await expectListeners(page.request, 0);
  await createOrder(page.request);
  await expect(offers).toContainText("0건");
  await setHidden(page, false);
  await expect(offers).toContainText("1건");
});

test("로그인은 칸과 서비스·관리자 사이에서 섞이지 않는다", async ({ page, baseURL }) => {
  await openBoard(page);
  const status = async (path: string, headers?: Record<string, string>) => (await page.request.get(path, { headers })).status();

  expect(await status("/pane/1/api/service/me")).toBe(200);
  expect(await status("/pane/3/api/admin/me")).toBe(200);
  // 서비스 로그인으로 관리자 API를, 관리자 로그인으로 서비스 API를 쓸 수 없다.
  expect(await status("/pane/1/api/admin/me")).toBe(401);
  expect(await status("/pane/1/api/admin/events")).toBe(401);
  expect(await status("/pane/3/api/service/me")).toBe(401);
  // 칸 밖에서는 칸의 로그인을 쓸 수 없고, 헤더로 칸을 속일 수도 없다.
  expect(await status("/api/service/me")).toBe(401);
  const cookie = (await page.context().cookies(`${baseURL}/pane/1`)).map((c) => `${c.name}=${c.value}`).join("; ");
  expect(cookie).toContain("wdd_service_p1=");
  expect(await status("/api/service/me", { cookie, "x-wdd-pane": "1" })).toBe(401);
  // 없는 칸과 칸 안의 칸은 없는 주소다.
  for (const path of ["/pane/4/login", "/pane", "/pane/1/pane/2/login", "/pane/1/demo"]) expect(await status(path)).toBe(404);
});

test("계정을 바꾸면 이전 로그인은 쓸 수 없고, 로그인이 사라진 화면은 계정 선택으로 돌아간다", async ({ page, baseURL }) => {
  const panes = await openBoard(page);
  const old = (await page.context().cookies(`${baseURL}/pane/1`)).find((c) => c.name === "wdd_service_p1")!.value;
  await panes[0]!.getByRole("combobox", { name: "계정" }).selectOption({ label: "기사 01" });
  await expect(panes[0]!.getByRole("link", { name: "내 배차" })).toBeVisible();
  const me = await page.request.get("/pane/1/api/service/me", { headers: { cookie: `wdd_service_p1=${old}` } });
  expect(me.status()).toBe(401);

  await page.context().clearCookies();
  await setHidden(page, true);
  await setHidden(page, false);
  await expect(panes[1]!.getByRole("heading", { name: "데모 계정 선택" })).toBeVisible();
});

test("계정 전환 막대로 역할을 오가고, 로그인하지 않으면 계정 선택으로 보낸다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/pane/1/admin");
  await expect(page).toHaveURL("/pane/1/admin/login");
  await page.goto("/");
  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("button", { name: /^기사/ })).toHaveCount(12);
  await expect(page.getByRole("button", { name: "기사 12" })).toContainText("승인 대기");

  for (const [name, path] of [["기사 12", "/"], ["관리자 01", "/admin"], ["B토건(가상)", "/"]] as const) {
    await page.getByRole("combobox", { name: "계정" }).selectOption({ label: name });
    await expect(page.getByRole("navigation", { name: "메뉴" })).toBeVisible();
    await expect(page).toHaveURL(path);
    await expectAccount(page, name);
    await expect(page.getByText("가상 데이터로 만든 시연용")).toBeVisible();
  }
  // 이미 로그인했으면 계정 선택 화면에 머물지 않는다.
  await page.goto("/login");
  await expect(page).toHaveURL("/");
  await expectAccount(page, "B토건(가상)");
});

test("데이터를 초기화하면 열린 화면이 로그인을 유지한 채 다시 불러온다", async ({ page }) => {
  const panes = await openBoard(page);
  const offers = panes[1]!.getByRole("region", { name: "받은 제안" });
  await createOrder(page.request);
  await expect(offers).toContainText("1건");
  expect((await page.request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
  await expect(offers).toContainText("0건");
  for (const [i, pane] of panes.entries()) await expectAccount(pane, ACCOUNTS[i]!.name);
  await createOrder(page.request);
  await expect(offers).toContainText("1건");
});
