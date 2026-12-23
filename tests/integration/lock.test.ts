import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { DataDirInUseError, lockDataDir } from "@/server/db/lock";
import { openPglite } from "@/server/db/pglite";

let root: string;
let dir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "wdd-lock-"));
  dir = path.join(root, "data");
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

async function otherProcess() {
  const child = spawn(
    process.execPath,
    ["--experimental-strip-types", "--no-warnings", "tests/support/hold-lock.mjs", dir],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const [line] = await once(child.stdout, "data");
  return { child, said: String(line).trim() };
}

// 느린 Windows 환경에서는 DB를 새로 만드는 데만 몇 초가 걸린다.
test("다른 프로세스가 연 폴더는 열 수 없고, 강제 종료되면 바로 열 수 있다", { timeout: 30_000 }, async () => {
  const { child, said } = await otherProcess();
  expect(said).toBe("locked");
  await expect(openPglite(dir)).rejects.toBeInstanceOf(DataDirInUseError);

  child.kill("SIGKILL");
  await once(child, "exit");
  // 잠금이 바로 풀리는지는 DB를 만드는 시간과 따로 확인한다.
  lockDataDir(dir)();
  console.time("DB 만들기");
  const db = await openPglite(dir);
  console.timeEnd("DB 만들기");
  await db.close();
});

test("이 프로세스가 연 폴더를 다른 프로세스가 열 수 없다", async () => {
  const unlock = lockDataDir(dir);
  expect((await otherProcess()).said).toBe("DataDirInUseError");
  expect(() => lockDataDir(dir)).toThrow(DataDirInUseError);
  expect(() => lockDataDir(dir + path.sep)).toThrow(DataDirInUseError);
  unlock();
  unlock(); // 두 번 풀어도 괜찮다.
  lockDataDir(dir)();
});
