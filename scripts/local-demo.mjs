// 데모를 설치하고 켠다. Windows, macOS, Linux에서 같은 명령을 쓴다.
// 사용법: node scripts/local-demo.mjs start|stop|status [--no-open]
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

process.chdir(path.join(import.meta.dirname, ".."));
const STATE = ".data/demo.json";
const LOG = ".data/demo.log";
const INSTALLED = ".data/installed.sha256";
const START_LIMIT_MS = 180_000;
const [command = "start", ...flags] = process.argv.slice(2);

const status = (url) => fetch(url, { signal: AbortSignal.timeout(60_000) }).then((r) => r.status, () => 0);
const tail = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").split("\n").slice(-30).join("\n") : "");

/** 켜 둔 서버. 실행할 때 준 값이 같아야 우리가 켠 서버로 본다. */
async function current() {
  let state;
  try {
    state = JSON.parse(fs.readFileSync(STATE, "utf8"));
  } catch {
    return null; // 켠 적이 없거나 기록이 손상됨
  }
  const stats = await fetch(`${state.origin}/api/demo/stats`, { signal: AbortSignal.timeout(60_000) }).then((r) => r.json(), () => null);
  return stats?.runId === state.runId ? state : null;
}

function killTree(pid) {
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
  else
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      // 이미 끝난 프로세스
    }
}

function install() {
  const hash = createHash("sha256").update(fs.readFileSync("package-lock.json")).digest("hex");
  const done = fs.existsSync(INSTALLED) && fs.readFileSync(INSTALLED, "utf8") === hash;
  if (done && fs.existsSync("node_modules/next")) return;
  console.log("필요한 패키지를 설치합니다.");
  // Windows의 npm은 셸을 거쳐야 실행된다.
  const result = spawnSync("npm ci --no-fund --no-audit", { stdio: "inherit", shell: true });
  if (result.status !== 0) throw new Error("패키지를 설치하지 못했습니다.");
  fs.writeFileSync(INSTALLED, hash);
}

function freePort(port = 3000) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(freePort(port + 1)));
    server.listen(port, () => server.close(() => resolve(port)));
  });
}

function openBrowser(url) {
  if (flags.includes("--no-open")) return true;
  const attempts = {
    win32: [["cmd", ["/c", "start", "", url]]],
    darwin: [["open", [url]]],
  }[process.platform] ?? [
    ["wslview", [url]],
    ["powershell.exe", ["-NoProfile", "-Command", `Start-Process '${url}'`]],
    ...(process.env.DISPLAY || process.env.WAYLAND_DISPLAY ? [["xdg-open", [url]]] : []),
  ];
  return attempts.some(([name, args]) => spawnSync(name, args, { stdio: "ignore" }).status === 0);
}

function announce(url) {
  console.log(`켜져 있습니다: ${url}`);
  if (!openBrowser(url)) console.log("브라우저를 자동으로 열지 못했습니다.");
}

async function start() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new Error(`Node.js 22.13 이상이 필요합니다. 현재: ${process.version}`);
  fs.mkdirSync(".data", { recursive: true });
  const already = await current();
  if (already) return announce(`${already.origin}/demo`);
  install();

  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const runId = randomUUID();
  const log = fs.openSync(LOG, "w");
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(port)], {
    detached: true,
    windowsHide: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, WDD_RUN_ID: runId },
  });
  let ended = false;
  child.once("exit", () => (ended = true));

  try {
    const deadline = Date.now() + START_LIMIT_MS;
    while ((await status(`${origin}/demo`)) !== 200) {
      if (ended || Date.now() > deadline) throw new Error("서버가 켜지지 않았습니다.");
      await sleep(500);
    }
    for (const page of ["/", "/admin", "/pane/1/login", "/api/demo/stats"]) {
      const code = await status(origin + page);
      if (code !== 200) throw new Error(`${page} 주소가 ${code}로 응답했습니다.`);
    }
  } catch (error) {
    if (!ended) killTree(child.pid); // 실패하면 서버와 잠금을 남기지 않는다.
    console.error(tail());
    throw error;
  }
  fs.writeFileSync(STATE, JSON.stringify({ pid: child.pid, origin, runId }));
  child.unref();
  announce(`${origin}/demo`);
}

async function stop() {
  const state = await current();
  if (!state) return console.log("켜져 있지 않습니다.");
  killTree(state.pid);
  for (let i = 0; i < 50 && (await status(`${state.origin}/api/demo/stats`)) !== 0; i++) await sleep(100);
  fs.rmSync(STATE);
  console.log("껐습니다.");
}

async function show() {
  const state = await current();
  console.log(state ? `켜져 있습니다: ${state.origin}/demo` : "켜져 있지 않습니다.");
}

const run = { start, stop, status: show }[command];
if (!run) {
  console.error("사용법: node scripts/local-demo.mjs start|stop|status [--no-open]");
  process.exit(2);
}
try {
  await run();
  process.exit(0);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
