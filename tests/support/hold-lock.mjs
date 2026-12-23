// 데이터 폴더를 잠근 채 기다린다. 다른 프로세스 역할로 쓴다.
import { lockDataDir } from "../../src/server/db/lock.ts";

try {
  lockDataDir(process.argv[2]);
  console.log("locked");
  setInterval(() => {}, 1000);
} catch (error) {
  console.log(error.name);
}
