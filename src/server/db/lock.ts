import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export class DataDirInUseError extends Error {
  constructor(dir: string) {
    super(`다른 프로세스가 데이터 폴더를 쓰고 있습니다: ${dir}`);
    this.name = "DataDirInUseError";
  }
}

/**
 * 데이터 폴더를 한 프로세스만 열게 한다.
 *
 * PGlite는 두 프로세스가 같은 폴더를 열어도 막지 않고, 한쪽 기록이 조용히 사라진다.
 * SQLite의 배타 잠금은 OS 파일 잠금이라 프로세스가 강제 종료돼도 자동으로 풀린다.
 * 그래서 남은 잠금을 판별해 지우는 처리가 필요 없다.
 */
export function lockDataDir(dataDir: string): () => void {
  const dir = path.resolve(dataDir); // 끝에 붙은 / 때문에 다른 잠금 파일을 쓰지 않게 한다.
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const lock = new DatabaseSync(`${dir}.lock`);
  try {
    lock.exec("PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE");
  } catch (error) {
    lock.close();
    const code = (error as { errcode?: number }).errcode;
    if (code !== undefined && (code & 0xff) === 5 /* SQLITE_BUSY와 그 세부 코드 */) throw new DataDirInUseError(dir);
    throw error;
  }
  let locked = true;
  return () => {
    if (!locked) return;
    locked = false;
    lock.close();
  };
}
