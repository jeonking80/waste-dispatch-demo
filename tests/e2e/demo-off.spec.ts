import { expect, test } from "@playwright/test";

test("시연 모드를 끄면 계정 선택 대신 안내가 나온다", async ({ page }) => {
  for (const path of ["/login", "/admin/login"]) {
    await page.goto(path);
    await expect(page.getByText("시연 모드가 꺼져 있어")).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("combobox")).toHaveCount(0);
  }
});

test("시연 모드를 끄면 시연 보드, 칸 로그인, 데모 API가 모두 막힌다", async ({ request }) => {
  for (const path of ["/demo", "/pane/1/login", "/pane/1/api/service/me", "/api/demo/stats", "/api/demo/trace"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  for (const path of ["/api/demo/login", "/api/demo/reset", "/api/demo/scenario", "/api/demo/rush", "/pane/1/api/demo/login"]) {
    expect((await request.post(path, { data: { accountId: "admin-01", id: 1 } })).status(), path).toBe(404);
  }
  expect((await request.delete("/api/demo/trace")).status()).toBe(404);
  expect((await request.get("/login")).status()).toBe(200);
});
