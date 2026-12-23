import { expect, test, type FrameLocator, type Page } from "@playwright/test";

const ACCOUNTS = [
  { title: "배출자", name: "A건설(가상)" },
  { title: "기사", name: "기사 01" },
  { title: "관리자", name: "관리자 01" },
];

const stats = async (page: Page) => (await page.request.get("/api/demo/stats")).json();
const expectListeners = (page: Page, n: number) => expect.poll(async () => (await stats(page)).listeners).toBe(n);

async function openBoard(page: Page): Promise<FrameLocator[]> {
  await page.goto("/demo");
  const panes = ACCOUNTS.map(({ title }) => page.frameLocator(`iframe[title="${title}"]`));
  for (const [i, pane] of panes.entries()) {
    await pane.getByRole("button", { name: ACCOUNTS[i]!.name }).click();
    await expect(pane.getByTestId("account")).toHaveText(ACCOUNTS[i]!.name);
  }
  return panes;
}

test.afterEach(async ({ page, context, request }) => {
  await page.close();
  await context.close();
  await expect.poll(async () => (await (await request.get("/api/demo/stats")).json()).listeners).toBe(0);
});

test("세 칸이 링크 이동과 새로고침 뒤에도 서로 다른 계정을 유지한다", async ({ page }) => {
  const panes = await openBoard(page);
  for (const [i, pane] of panes.entries()) {
    await pane.getByRole("link", { name: "계정 선택" }).click();
    await pane.getByRole("link", { name: "처음으로" }).click();
    await expect(pane.getByTestId("account")).toHaveText(ACCOUNTS[i]!.name);
  }
  for (const frame of page.frames().slice(1)) {
    expect(new URL(frame.url()).pathname).toMatch(/^\/pane\/[123](\/|$)/);
    await frame.evaluate(() => location.reload());
  }
  for (const [i, pane] of panes.entries()) await expect(pane.getByTestId("account")).toHaveText(ACCOUNTS[i]!.name);
});

test("한 칸의 변경이 세 칸에 바로 반영되고, 연속 요청이 막히지 않는다", async ({ page }) => {
  const panes = await openBoard(page);
  await expectListeners(page, 3);
  const before = (await stats(page)).events;

  // 칸마다 알림 연결을 연 채로 요청 60건을 보낸다. 연결이 모자라면 여기서 멈춘다.
  const frames = page.frames().slice(1);
  const protocols = await Promise.all(
    frames.map((frame) =>
      frame.evaluate(async () => {
        const prefix = location.pathname.split("/").slice(0, 3).join("/");
        await Promise.all(Array.from({ length: 20 }, () => fetch(`${prefix}/api/demo/ping`, { method: "POST" })));
        return (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).nextHopProtocol;
      }),
    ),
  );
  expect(protocols).toEqual(["http/1.1", "http/1.1", "http/1.1"]);
  for (const pane of panes) await expect(pane.getByTestId("total")).toHaveText(String(before + 60));

  await panes[1]!.getByRole("button", { name: "변경 보내기" }).click();
  for (const pane of panes) await expect(pane.getByTestId("total")).toHaveText(String(before + 61));
});

test("숨겨진 화면은 연결을 놓아 주고, 다시 보이면 놓친 변경을 받는다", async ({ page }) => {
  const panes = await openBoard(page);
  await expectListeners(page, 3);
  const setHidden = (hidden: boolean) =>
    Promise.all(
      page.frames().slice(1).map((frame) =>
        frame.evaluate((value) => {
          Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
          document.dispatchEvent(new Event("visibilitychange"));
        }, hidden),
      ),
    );

  await setHidden(true);
  await expectListeners(page, 0);
  await page.request.post("/api/demo/ping");
  const { events } = await stats(page);
  await expect(panes[0]!.getByTestId("total")).not.toHaveText(String(events));
  await setHidden(false);
  for (const pane of panes) await expect(pane.getByTestId("total")).toHaveText(String(events));
});

test("로그인은 칸과 서비스·관리자 사이에서 섞이지 않는다", async ({ page }) => {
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
  const cookie = (await page.context().cookies("http://localhost:3210/pane/1")).map((c) => `${c.name}=${c.value}`).join("; ");
  expect(cookie).toContain("wdd_service_p1=");
  expect(await status("/api/service/me", { cookie, "x-wdd-pane": "1" })).toBe(401);
  // 없는 칸과 칸 안의 칸은 없는 주소다.
  for (const path of ["/pane/4/login", "/pane", "/pane/1/pane/2/login", "/pane/1/demo"]) expect(await status(path)).toBe(404);
});

test("계정을 바꾸면 이전 로그인은 쓸 수 없고, 로그인이 사라진 화면은 계정 선택으로 돌아간다", async ({ page }) => {
  const panes = await openBoard(page);
  const cookies = () => page.context().cookies("http://localhost:3210/pane/1");
  const old = (await cookies()).find((c) => c.name === "wdd_service_p1")!.value;
  await panes[0]!.getByRole("link", { name: "계정 선택" }).click();
  await panes[0]!.getByRole("button", { name: "기사 01" }).click();
  await expect(panes[0]!.getByTestId("account")).toHaveText("기사 01");
  const me = await page.request.get("/pane/1/api/service/me", { headers: { cookie: `wdd_service_p1=${old}` } });
  expect(me.status()).toBe(401);

  await page.context().clearCookies();
  const frame = page.frames().find((f) => f.url().includes("/pane/2"))!;
  await frame.evaluate(() => {
    for (const hidden of [true, false]) {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });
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

  const switcher = page.getByRole("combobox", { name: "계정" });
  for (const [name, path] of [["기사 08", "/"], ["관리자 01", "/admin"], ["B토건(가상)", "/"]] as const) {
    await switcher.selectOption({ label: name });
    await expect(page.getByTestId("account")).toHaveText(name);
    await expect(page).toHaveURL(path);
    await expect(page.getByText("가상 데이터로 만든 시연용")).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("데이터를 초기화하면 열린 화면이 로그인을 유지한 채 다시 불러온다", async ({ page }) => {
  const panes = await openBoard(page);
  await expectListeners(page, 3);
  await panes[1]!.getByRole("button", { name: "변경 보내기" }).click();
  await expect(panes[0]!.getByTestId("total")).not.toHaveText("0");
  expect((await page.request.post("/api/demo/reset")).status()).toBe(200);
  for (const [i, pane] of panes.entries()) {
    await expect(pane.getByTestId("total")).toHaveText("0");
    await expect(pane.getByTestId("account")).toHaveText(ACCOUNTS[i]!.name);
  }
  await panes[1]!.getByRole("button", { name: "변경 보내기" }).click();
  for (const pane of panes) await expect(pane.getByTestId("total")).toHaveText("1");
});
