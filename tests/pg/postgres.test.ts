import { randomBytes } from "node:crypto";
import { openPostgres } from "@/server/db/postgres";
import { dbContract } from "../support/db-contract";
import { flowContract } from "../support/flow-contract";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL이 필요합니다. 실행 방법은 README를 참고하세요.");

// 시험마다 새 DB를 만들고 끝나면 지운다. 기존 DB는 건드리지 않는다.
async function open() {
  const name = `wdd_test_${randomBytes(6).toString("hex")}`;
  const admin = openPostgres(url!);
  await admin.exec(`CREATE DATABASE ${name}`);
  const target = new URL(url!);
  target.pathname = `/${name}`;
  const db = openPostgres(target.href);
  return {
    ...db,
    async close() {
      await db.close();
      await admin.exec(`DROP DATABASE ${name}`);
      await admin.close();
    },
  };
}

dbContract("서버형 PostgreSQL", open);
flowContract("서버형 PostgreSQL", open, { rounds: 100 });
