import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { migrate } from "@/server/db/migrate";
import type { Db } from "@/server/db/types";
import { mutate, subscribe } from "@/server/events/bus";

// M1에서 만들 배차·원장 테이블의 제약만 미리 확인한다.
const PROBE = `
  CREATE TABLE probe_dispatches (
    id int PRIMARY KEY, vehicle_id int NOT NULL, during tstzrange NOT NULL, status text NOT NULL,
    EXCLUDE USING gist (vehicle_id WITH =, during WITH &&) WHERE (status IN ('CONFIRMED', 'IN_PROGRESS'))
  );
  CREATE TABLE probe_ledger (id int PRIMARY KEY, amount int NOT NULL);
  CREATE FUNCTION probe_deny() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'append only'; END $$;
  CREATE TRIGGER deny_row BEFORE UPDATE OR DELETE ON probe_ledger FOR EACH ROW EXECUTE FUNCTION probe_deny();
  CREATE TRIGGER deny_truncate BEFORE TRUNCATE ON probe_ledger FOR EACH STATEMENT EXECUTE FUNCTION probe_deny();
  INSERT INTO probe_ledger VALUES (1, 1000);
`;

const SLOT_08 = "[2026-12-24 08:00+09,2026-12-24 10:00+09)";
const SLOT_10 = "[2026-12-24 10:00+09,2026-12-24 12:00+09)";

/** PGlite와 서버형 PostgreSQL이 똑같이 지켜야 하는 동작 */
export function dbContract(name: string, open: () => Promise<Db>) {
  describe(name, () => {
    let db: Db;

    beforeAll(async () => {
      db = await open();
      await migrate(db);
      await db.exec(PROBE);
    });
    afterAll(() => db?.close());

    const add = (id: number, vehicle: number, slot: string, status: string) =>
      db.query("INSERT INTO probe_dispatches VALUES ($1, $2, $3, $4)", [id, vehicle, slot, status]);
    const overlap = { code: "23P01" };

    describe("같은 차량의 시간 겹침", () => {
      beforeEach(async () => {
        await db.query("DELETE FROM probe_dispatches");
        await add(1, 1, SLOT_08, "CONFIRMED");
      });

      test.each(["CONFIRMED", "IN_PROGRESS"])("%s 끼리 겹치면 거부한다", async (status) => {
        await expect(add(2, 1, SLOT_08, status)).rejects.toMatchObject(overlap);
      });
      test("이어지는 시간대, 다른 차량, 취소된 배차는 허용한다", async () => {
        await add(2, 1, SLOT_10, "CONFIRMED");
        await add(3, 2, SLOT_08, "CONFIRMED");
        await add(4, 1, SLOT_08, "CANCELLED");
      });
      test("취소된 배차를 되살려 겹치게 만들 수 없다", async () => {
        await add(2, 1, SLOT_08, "CANCELLED");
        await expect(db.query("UPDATE probe_dispatches SET status = 'CONFIRMED' WHERE id = 2")).rejects.toMatchObject(overlap);
      });
    });

    test.each(["UPDATE probe_ledger SET amount = 0", "DELETE FROM probe_ledger", "TRUNCATE probe_ledger"])(
      "원장은 고칠 수 없다: %s",
      async (sql) => {
        await expect(db.query(sql)).rejects.toThrow("append only");
        expect(await db.query("SELECT amount FROM probe_ledger")).toEqual([{ amount: 1000 }]);
      },
    );

    test("마이그레이션을 다시 실행해도 문제가 없다", () => migrate(db));

    test("큰 정수를 숫자로 돌려준다", async () => {
      expect(await db.query("SELECT 5::bigint AS n")).toEqual([{ n: 5 }]);
    });

    test("변경이 실패하면 기록도 되돌리고 알리지 않는다", async () => {
      const heard: string[] = [];
      const stop = subscribe((s) => s.type === "change" && heard.push(s.topic));
      const count = async () => (await db.query<{ n: number }>("SELECT count(*) AS n FROM events"))[0]!.n;
      const before = await count();

      await expect(
        mutate(db, async (_tx, emit) => {
          await emit("rolled-back");
          throw new Error("실패");
        }),
      ).rejects.toThrow("실패");
      expect(await count()).toBe(before);
      expect(heard).toEqual([]);

      await mutate(db, (_tx, emit) => emit("saved"));
      expect(await count()).toBe(before + 1);
      expect(heard).toEqual(["saved"]);
      stop();
    });

    test("한 화면의 실패가 저장이나 다른 화면에 영향을 주지 않는다", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const heard: string[] = [];
      const stops = [
        subscribe(() => {
          throw new Error("끊긴 화면");
        }),
        subscribe((s) => s.type === "change" && heard.push(s.topic)),
      ];
      await expect(mutate(db, async (_tx, emit) => (await emit("isolated"), "저장됨"))).resolves.toBe("저장됨");
      expect(heard).toEqual(["isolated"]);
      expect(log).toHaveBeenCalledOnce();
      stops.forEach((stop) => stop());
      log.mockRestore();
    });
  });
}
