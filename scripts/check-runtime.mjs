// 실제 서버 프로세스로 PGlite의 수명을 확인한다: 코드 자동 반영, 강제 종료 뒤 재시작, 동시 열기 거부.
// 사용법: node scripts/check-runtime.mjs dev|start   (start는 next build를 먼저 실행해야 한다)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const mode = process.argv[2];
assert(mode === "dev" || mode === "start", "dev 또는 start를 지정하세요.");
const HMR_FILE = "src/server/db/index.ts";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "wdd-runtime-"));
const basePort = mode === "dev" ? 3220 : 3230;
const running = new Set();
let cookie = ""; // 로그인은 서버를 다시 켜도 남아 있어야 하므로 한 번만 한다.
const ORDER = {
  loadingSiteId: "loading-01",
  unloadingSiteId: "unloading-01",
  wasteType: "CONCRETE",
  tonnage: 15,
  date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
  slot: 1,
  fare: 1000,
  count: 1,
};

async function start(command, port, { dataDir = path.join(root, "data") } = {}) {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", command, "-p", String(port)], {
    env: { ...process.env, WDD_DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true, // 자식 프로세스까지 한 번에 종료하기 위해 묶는다.
  });
  let log = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (log += chunk));
  const server = {
    url: (p) => `http://localhost:${port}${p}`,
    log: () => log,
    stats: async () => (await fetch(server.url("/api/demo/stats"))).json(),
    login: async () => {
      const response = await fetch(server.url("/api/demo/login"), { method: "POST", body: JSON.stringify({ accountId: "shipper-a" }) });
      cookie = response.headers.get("set-cookie").split(";")[0];
    },
    /** 주문 1건을 등록한다. 기록(events)이 1건 늘어난다. */
    write: async () => {
      const response = await fetch(server.url("/api/service/commands/order.create"), {
        method: "POST",
        headers: { cookie, "Idempotency-Key": randomUUID() },
        body: JSON.stringify(ORDER),
      });
      assert.equal(response.status, 200, await response.text());
    },
    killNow: () => process.kill(-child.pid, "SIGKILL"),
    async kill() {
      if (!running.delete(server)) return;
      server.killNow();
      if (child.exitCode === null && child.signalCode === null) await once(child, "exit");
    },
  };
  running.add(server);
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error(`서버가 종료됨\n${log}`);
    // DB를 열지 못한 서버도 켜진 것은 알 수 있어야 하므로 답이 오기만 하면 된다.
    if (await fetch(server.url("/api/service/me")).then(() => true, () => false)) return server;
    await sleep(200);
  }
  throw new Error(`서버가 켜지지 않음\n${log}`);
}

const original = fs.readFileSync(HMR_FILE, "utf8");
// 도중에 멈춰도 고친 파일과 켜 둔 서버를 남기지 않는다.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    fs.writeFileSync(HMR_FILE, original);
    for (const server of running) server.killNow();
    process.exit(1);
  });
}
try {
  let server = await start(mode, basePort);
  await server.login();
  const base = (await server.stats()).events; // 처음 켜면 샘플 데이터가 들어 있다.
  assert(base > 0);
  await Promise.all(Array.from({ length: 5 }, () => server.write()));
  assert.equal((await server.stats()).events, base + 5);

  if (mode === "dev") {
    // DB를 여는 파일 자체를 고쳐 다시 읽게 한다.
    for (let i = 1; i <= 3; i++) {
      fs.writeFileSync(HMR_FILE, original.replace("return store.__wddDbOpens ?? 0;", `return (store.__wddDbOpens ?? 0) + ${i * 100};`));
      let opens = 0;
      for (let t = 0; t < 50 && opens !== i * 100 + 1; t++) {
        await sleep(100);
        opens = (await server.stats()).dbOpens;
      }
      assert.equal(opens, i * 100 + 1, "코드가 반영되고 DB는 한 번만 열려 있어야 한다");
      await server.write();
    }
    fs.writeFileSync(HMR_FILE, original);
    assert.equal((await server.stats()).events, base + 8);
    console.log("통과: 코드를 3번 고쳐도 DB는 한 번만 열리고 데이터가 유지된다");
  }

  const before = (await server.stats()).events;
  const second = await start("start", basePort + 1);
  assert.equal((await fetch(second.url("/api/demo/stats"))).status, 500);
  assert.match(second.log(), /DataDirInUseError/);
  await server.write();
  assert.equal((await server.stats()).events, before + 1);
  console.log("통과: 같은 폴더를 여는 두 번째 서버는 거부되고 첫 서버는 그대로 동작한다");

  // 기록 직후 강제 종료를 되풀이한다.
  for (let i = 1; i <= 2; i++) {
    await server.write();
    await server.kill();
    server = await start(mode, basePort);
    assert.equal((await server.stats()).events, before + 1 + i);
  }
  console.log("통과: 강제 종료한 뒤에도 다시 켜지고 저장된 데이터가 남아 있다");
} finally {
  fs.writeFileSync(HMR_FILE, original);
  await Promise.all([...running].map((s) => s.kill()));
  fs.rmSync(root, { recursive: true, force: true });
}
