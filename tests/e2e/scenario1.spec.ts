import { expect, test, type Page } from "@playwright/test";
import { command, createOrder, openBoard } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/demo/reset", { data: { samples: false } })).status()).toBe(200);
});

test("시나리오 1: 주문 등록부터 수령 확인까지 세 화면이 새로고침 없이 이어진다", async ({ page }) => {
  const [shipper, driver, admin] = await openBoard(page) as [ReturnType<Page["frameLocator"]>, ReturnType<Page["frameLocator"]>, ReturnType<Page["frameLocator"]>];
  await admin.getByRole("link", { name: "정산", exact: true }).click();
  await expect(admin.getByRole("heading", { level: 1, name: "정산" })).toBeVisible();
  // 화면이 새로 열리면 사라지는 표시를 남겨, 끝날 때까지 새로고침이 없었는지 확인한다.
  const frames = page.frames().slice(1);
  for (const frame of frames) await frame.evaluate(() => void (document.documentElement.dataset.opened = "once"));

  await shipper.getByRole("link", { name: "주문 등록" }).click();
  await shipper.getByLabel("필요 대수").fill("1");
  await shipper.getByLabel("1대당 운송료(원)").fill("320000");
  await shipper.getByRole("button", { name: "주문 등록" }).click();
  await expect(shipper.getByRole("heading", { level: 1 })).toHaveText("주문 1번");
  await expect(shipper.getByTestId("order-status")).toHaveText("모집 중");

  const offer = driver.getByRole("region", { name: "받은 제안" }).getByRole("listitem").filter({ hasText: "320,000원" });
  await offer.getByRole("button", { name: "수락" }).click();
  await expect(shipper.getByTestId("order-status")).toHaveText("모집 마감");
  await expect(shipper.getByTestId("dispatch-status")).toHaveText("배차 확정");

  await driver.getByRole("link", { name: "작업 내용 보기" }).click();
  await driver.getByRole("button", { name: "운행 시작" }).click();
  await expect(shipper.getByTestId("dispatch-status")).toHaveText("운행 중");

  await driver.getByRole("link", { name: "완료 보고" }).click();
  const report = driver.getByRole("button", { name: "완료 보고" });
  await expect(driver.getByRole("status")).toContainText("모두 첨부해야 완료 보고를 제출할 수 있습니다");
  await driver.getByLabel("하차 사진").check();
  await driver.getByLabel("계량표").check();
  await expect(driver.getByRole("status")).toContainText("배출자가 완료를 확인합니다");
  await report.click();
  await expect(driver.getByTestId("dispatch-status")).toHaveText("확인 대기");

  await shipper.getByRole("button", { name: "완료 확인" }).click();
  // 관리자가 누르지 않아도 바로 정산이 등록된다.
  for (const pane of [shipper, driver]) await expect(pane.getByTestId("dispatch-status")).toHaveText("정산 등록됨");
  await expect(driver.getByRole("list", { name: "진행 단계" }).getByRole("listitem")).toHaveText(["배차 확정 끝남", "운행 중 끝남", "완료 보고 끝남", "정산 등록 끝남"]);
  // 지급하기 전이므로 주문은 아직 끝나지 않는다.
  await expect(shipper.getByTestId("order-status")).toHaveText("모집 마감");
  for (const pane of [shipper, driver]) await expect(pane.getByText("정산 1번 · 지급 대기")).toBeVisible();
  await expect(admin.getByTestId("settlement-status")).toHaveText("지급 대기");

  await driver.getByRole("link", { name: "정산 1번 보기" }).click();
  await expect(driver.getByTestId("settlement-status")).toHaveText("지급 대기");
  await expect(driver.getByText("까지 정산 장부에 유지되며")).toHaveCount(0);
  await shipper.getByRole("link", { name: "정산 1번 보기" }).click();
  const notice = shipper.getByText(/지급 예정일\(\d{4}-\d{2}-\d{2}\)까지 정산 장부에 유지되며, 송금 후 아래에서 바로 지급을 입력할 수 있습니다\./);
  await expect(notice).toBeVisible();
  await shipper.getByRole("button", { name: "320,000원 지급 입력" }).click();
  await expect(driver.getByTestId("settlement-status")).toHaveText("수령 확인 대기");
  await expect(notice).toHaveCount(0);
  await driver.getByRole("button", { name: "수령 확인" }).click();
  for (const pane of [shipper, admin]) await expect(pane.getByTestId("settlement-status")).toHaveText("정산 완료");

  await shipper.getByRole("link", { name: "주문 1번 보기" }).click();
  await expect(shipper.getByTestId("order-status")).toHaveText("종료");
  await expect(shipper.getByText("정산 1번 · 정산 완료")).toBeVisible();
  await expect(shipper.getByRole("region", { name: "진행 기록" }).getByRole("listitem")).toHaveCount(9);
  for (const frame of frames) expect(await frame.evaluate(() => document.documentElement.dataset.opened)).toBe("once");
});

test("답을 받지 못해 다시 눌러도 한 번만 처리하고, 먼저 마감된 제안에는 이유를 알려 준다", async ({ page }) => {
  const [shipper, driver] = await openBoard(page);
  await shipper!.getByRole("link", { name: "주문 등록" }).click();
  // 서버는 처리했지만 답이 오지 않은 상황
  let lost = 0;
  await page.route("**/commands/order.create", async (route) => {
    if (lost++) return route.continue();
    await route.fetch();
    await route.abort();
  });
  const submit = shipper!.getByRole("button", { name: "주문 등록" });
  await submit.click();
  await expect(shipper!.getByText("서버의 답을 받지 못했습니다. 다시 눌러 주세요.")).toBeVisible();
  await submit.click();
  await expect(shipper!.getByRole("heading", { level: 1 })).toHaveText("주문 1번");
  await expect(driver!.getByRole("region", { name: "받은 제안" })).toContainText("1건");

  // 기사 화면이 바뀌기 전에 다른 기사가 먼저 수락한 상황
  await page.request.post("/api/demo/login", { data: { accountId: "driver-02" } });
  await page.route("**/commands/offer.accept", async (route) => {
    const taken = await command(page.request, "/api/service/commands/offer.accept", { id: 2 });
    expect(taken.status()).toBe(200);
    await route.continue();
  });
  const refused = page.waitForResponse("**/pane/2/api/service/commands/offer.accept");
  await driver!.getByRole("button", { name: "수락" }).click();
  const response = await refused;
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({ code: "ALREADY_HANDLED", current: "CLOSED", error: "이미 처리됐습니다. 현재 상태: 제안 마감" });
  await expect(driver!.getByRole("region", { name: "받은 제안" })).toContainText("0건");
});

test("다른 업체와 다른 기사의 화면은 열 수 없고, 관리자 명령은 서비스 로그인으로 쓸 수 없다", async ({ page }) => {
  await openBoard(page);
  const id = await createOrder(page.request);
  const login = (accountId: string) => page.request.post("/api/demo/login", { data: { accountId } });
  const status = async (path: string) => (await page.request.get(path)).status();

  await login("shipper-b");
  for (const path of [`/orders/${id}`, "/orders/999", "/orders/abc", "/settlements/1"]) expect(await status(path), path).toBe(404);
  await login("driver-11"); // 조건이 맞지 않아 제안을 받지 않은 기사
  for (const path of [`/orders/${id}`, `/orders/${id}/report`, "/orders/new"]) expect(await status(path), path).toBe(404);

  expect((await command(page.request, "/api/admin/commands/dispatch.approve", { id: 1 })).status()).toBe(401);
  for (const action of ["dispatch.approve", "dispatch.settle", "order.fill", "toString"]) expect((await command(page.request, `/api/service/commands/${action}`, { id: 1 })).status(), action).toBe(404);
  const withoutKey = await page.request.post("/api/service/commands/dispatch.start", { data: { id: 1 } });
  expect(withoutKey.status()).toBe(422);
});

test("기사 화면은 360px 폭에서 옆으로 넘치지 않고, 권역으로 제안을 거를 수 있다", async ({ page }) => {
  await openBoard(page);
  const id = await createOrder(page.request);
  await createOrder(page.request, { loadingSiteId: "loading-02" });
  await page.goto("/pane/2");
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async (path: string) => {
    await page.goto(`/pane/2${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(360);
  };
  await fits("/");
  const offers = page.getByRole("region", { name: "받은 제안" });
  await expect(offers).toContainText("2건");
  await page.getByRole("link", { name: "2권역" }).click();
  await expect(offers).toContainText("1건");
  await expect(offers).toContainText("상차 현장 02");
  await page.getByRole("link", { name: "1권역" }).click();
  await offers.getByRole("button", { name: "수락" }).click();
  await expect(page.getByRole("region", { name: "오늘·예정 운행" })).toContainText("1건");

  await command(page.request, "/pane/2/api/service/commands/dispatch.start", { id: 1 });
  for (const path of ["/", "/orders", `/orders/${id}`, `/orders/${id}/report`]) await fits(path);
  await command(page.request, "/pane/2/api/service/commands/dispatch.report", { id: 1, location: "ARRIVED", evidence: ["PHOTO", "TICKET"] });
  await command(page.request, "/pane/1/api/service/commands/dispatch.confirm", { id: 1 });
  for (const path of ["/settlements", "/settlements/1"]) await fits(path);
});
