import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

// 시험 서버는 늘 빈 데이터로 시작하고, 개발용 데이터 폴더는 건드리지 않는다.
process.env.WDD_E2E_ROOT ??= fs.mkdtempSync(path.join(os.tmpdir(), "wdd-e2e-"));
const root = process.env.WDD_E2E_ROOT;
// 포트를 달리하면 --shard로 나눈 묶음을 동시에 실행할 수 있다.
const port = Number(process.env.WDD_E2E_PORT ?? 3210);

const server = (port: number, demoMode: string) => ({
  command: `npx next start -p ${port}`,
  url: `http://localhost:${port}/login`,
  env: { WDD_DATA_DIR: path.join(root, String(port)), DEMO_MODE: demoMode },
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: "tests/e2e",
  // 접속 수를 세는 시험이 있어 한 번에 하나씩 실행한다.
  workers: 1,
  reporter: "list",
  use: { trace: process.env.CI ? "retain-on-failure" : "off", screenshot: process.env.WDD_SCREENSHOT ? "on" : "off" },
  projects: [
    { name: "demo-on", testMatch: ["panes.spec.ts", "scenario*.spec.ts", "review-*.spec.ts", "exceptions.spec.ts", "demo-board.spec.ts"], use: { baseURL: `http://localhost:${port}` } },
    { name: "demo-off", testMatch: "demo-off.spec.ts", use: { baseURL: `http://localhost:${port + 1}` } },
  ],
  webServer: [server(port, "on"), server(port + 1, "off")],
});
