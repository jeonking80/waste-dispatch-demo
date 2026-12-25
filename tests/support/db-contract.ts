import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { SYSTEM, type Actor } from "@/domain/actor";
import { statusForBalance } from "@/domain/money";
import { perform, type Json } from "@/server/commands/perform";
import { transition } from "@/server/commands/transition";
import { migrate } from "@/server/db/migrate";
import { resetDb, seedIfEmpty } from "@/server/db/reset";
import type { Db } from "@/server/db/types";
import { mutate, subscribe, type Emit } from "@/server/events/bus";
import { SLOT_08, SLOT_10, addDispatch, addLedger, addOffer, addOrder, addPayment, addSettlement } from "./fixtures";

const OVERLAP = { code: "23P01" };
const CHECK = { code: "23514" };
const UNIQUE = { code: "23505" };
const RESTRICT = { code: "23001" };

const SHIPPER: Actor = { role: "shipper", id: "shipper-a", orgId: "shipper-a", approved: true };
const DRIVER: Actor = { role: "driver", id: "driver-01", orgId: null, approved: true };

const note = (emit: Emit, name: string) => emit({ entity: "test", entityId: name, action: "test", actor: SYSTEM });

/** PGlite와 서버형 PostgreSQL이 똑같이 지켜야 하는 동작 */
export function dbContract(name: string, open: () => Promise<Db>) {
  describe(name, () => {
    let db: Db;
    const count = async (from: string) => (await db.query<{ n: number }>(`SELECT count(*) AS n FROM ${from}`))[0]!.n;

    beforeAll(async () => {
      db = await open();
      await migrate(db);
      await seedIfEmpty(db);
    });
    afterAll(() => db?.close());

    // 서버 코드를 거치지 않고 SQL로 직접 어긴다.
    describe("DB가 직접 막는 것", () => {
      test("정원보다 많이 확정하거나 자리를 더 늘릴 수 없다", async () => {
        const order = await addOrder(db, { required_count: 2, remaining_count: 1 });
        const change = (by: number) => db.query("UPDATE orders SET remaining_count = remaining_count + $2 WHERE id = $1", [order, by]);
        await expect(change(-2)).rejects.toMatchObject(CHECK);
        await expect(change(2)).rejects.toMatchObject(CHECK);
        await change(-1);
      });

      describe("같은 차량의 시간 겹침", () => {
        beforeEach(async () => {
          await db.query("UPDATE dispatches SET status = 'CANCELLED'");
          await addDispatch(db, "01", SLOT_08, "CONFIRMED");
        });
        test.each(["CONFIRMED", "IN_PROGRESS"])("%s 끼리 겹치면 거부한다", (status) =>
          expect(addDispatch(db, "01", SLOT_08, status)).rejects.toMatchObject(OVERLAP),
        );
        test("이어지는 시간대, 다른 차량, 끝난 배차는 허용한다", async () => {
          await addDispatch(db, "01", SLOT_10, "CONFIRMED");
          await addDispatch(db, "02", SLOT_08, "CONFIRMED");
          await addDispatch(db, "01", SLOT_08, "CANCELLED");
          await addDispatch(db, "01", SLOT_08, "VERIFIED");
        });
        test("취소된 배차를 되살려 겹치게 만들 수 없다", async () => {
          const id = await addDispatch(db, "01", SLOT_08, "CANCELLED");
          await expect(db.query("UPDATE dispatches SET status = 'CONFIRMED' WHERE id = $1", [id])).rejects.toMatchObject(OVERLAP);
        });
      });

      test("정산 원장은 추가만 된다", async () => {
        const settlement = await addSettlement(db, await addDispatch(db, "03", SLOT_08, "SETTLED"));
        await addLedger(db, settlement);
        await addLedger(db, settlement, { kind: "ADJUSTMENT", amount: -5_000, reason: "AMOUNT_CORRECTED" });
        for (const sql of ["UPDATE ledger_entries SET amount = 1", "DELETE FROM ledger_entries", "TRUNCATE ledger_entries", "TRUNCATE settlements CASCADE"]) {
          await expect(db.query(sql), sql).rejects.toMatchObject(RESTRICT);
        }
        // 운송료는 정산마다 한 번만 기록한다.
        await expect(addLedger(db, settlement)).rejects.toMatchObject(UNIQUE);
        expect(await db.query("SELECT sum(amount)::bigint AS total FROM ledger_entries WHERE settlement_id = $1", [settlement])).toEqual([{ total: 95_000 }]);
      });

      test("배차 1건에 정산은 1건만 만든다", async () => {
        const dispatch = await addDispatch(db, "04", SLOT_08, "SETTLED");
        await addSettlement(db, dispatch);
        await expect(addSettlement(db, dispatch)).rejects.toMatchObject(UNIQUE);
        // 이의를 남긴 채 정산을 끝낼 수 없다.
        const disputed = "UPDATE settlements SET disputed_at = created_at, disputed_by = 'driver-01', dispute_reason = 'WRONG_AMOUNT'";
        await expect(db.query(`${disputed}, status = 'COMPLETED' WHERE dispatch_id = $1`, [dispatch])).rejects.toMatchObject(CHECK);
      });

      test("받는 쪽마다 사용 중인 계좌와 심사 중인 계좌는 1건씩이다", async () => {
        const add = (org: string, status: string) =>
          db.query("INSERT INTO payout_accounts (payee_org_id, label, status) VALUES ($1, '가상 계좌', $2)", [org, status]);
        await expect(add("carrier-1", "ACTIVE")).rejects.toMatchObject(UNIQUE);
        await add("carrier-1", "REVIEW");
        await add("carrier-2", "REVIEW");
        await expect(add("carrier-1", "REVIEW")).rejects.toMatchObject(UNIQUE);
        await add("carrier-1", "OLD");
        await add("carrier-1", "OLD");
      });
    });

    describe("상태 변경 공통 처리", () => {
      const run = <T extends Json | void>(actor: Actor, request: string, fn: Parameters<typeof perform<T>>[2], key: string = randomUUID()) =>
        perform(db, { userId: actor.id!, key, request }, fn);
      const statusOf = async (table: string, id: number) => (await db.query<{ status: string }>(`SELECT status FROM ${table} WHERE id = $1`, [id]))[0]!.status;

      test("상태와 기록을 함께 저장한다", async () => {
        const id = await addOrder(db);
        await run(SHIPPER, "close", async (c) => void (await transition(c, { action: "order.close", actor: SHIPPER, id })));
        expect(await db.query("SELECT status, close_reason FROM orders WHERE id = $1", [id])).toEqual([{ status: "CLOSED", close_reason: "MANUAL" }]);
        expect(await db.query("SELECT entity, entity_id, action, from_status, to_status, actor_role, actor_id, topic FROM events WHERE order_id = $1", [id])).toEqual([
          { entity: "order", entity_id: String(id), action: "order.close", from_status: "OPEN", to_status: "CLOSED", actor_role: "shipper", actor_id: "shipper-a", topic: `order:${id}` },
        ]);
      });

      test("허용하지 않는 요청은 아무것도 바꾸지 않는다", async () => {
        const id = await addOrder(db, { shipper_org_id: "shipper-b", loading_site_id: "loading-03" });
        const events = await count("events");
        const keys = await count("idempotency_keys");
        const attempt = (command: Omit<Parameters<typeof transition>[1], "id">, target = id) => run(command.actor, "x", async (c) => void (await transition(c, { ...command, id: target })));
        await expect(attempt({ action: "order.close", actor: SHIPPER })).rejects.toMatchObject({ code: "FORBIDDEN", current: null });
        await expect(attempt({ action: "order.close", actor: SHIPPER }, 999_999)).rejects.toMatchObject({ code: "NOT_FOUND" });
        const admin: Actor = { role: "admin", id: "admin-01", orgId: null, approved: true };
        await expect(attempt({ action: "order.cancel", actor: admin })).rejects.toMatchObject({ code: "INVALID_REASON" });
        await expect(attempt({ action: "order.cancel", actor: admin, reason: "직접 쓴 글" })).rejects.toMatchObject({ code: "INVALID_REASON" });
        expect(await statusOf("orders", id)).toBe("OPEN");
        expect(await count("events")).toBe(events);
        expect(await count("idempotency_keys")).toBe(keys);
      });

      test("동시에 처리하면 한쪽만 반영하고, 나머지에는 최신 상태와 함께 이미 처리됐다고 알린다", async () => {
        const id = await addOffer(db, await addOrder(db), "driver-01");
        const attempts = Array.from({ length: 10 }, (_, i) =>
          run(DRIVER, "x", async (c) => void (await transition(c, { action: i % 2 ? "offer.decline" : "offer.accept", actor: DRIVER, id }))),
        );
        const results = await Promise.allSettled(attempts);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const current = await statusOf("offers", id);
        for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "ALREADY_HANDLED", current });
        expect(await count(`events WHERE topic = 'offer:${id}'`)).toBe(1);
      });

      test("지급과 이의 제기가 겹쳐도 상태는 늘 잔액과 맞는다", async () => {
        const settlement = await addSettlement(db, await addDispatch(db, "05", SLOT_08, "SETTLED"));
        await db.query("UPDATE settlements SET payee_user_id = 'driver-01' WHERE id = $1", [settlement]);
        await addLedger(db, settlement);
        const pay = () =>
          run(SHIPPER, "pay", async (c) => {
            await transition(c, {
              action: "settlement.pay",
              actor: SHIPPER,
              id: settlement,
              decide: async () => {
                await addPayment(c.tx, settlement, 25_000);
                const [paid] = await c.tx.query<{ n: number }>("SELECT sum(amount)::bigint AS n FROM payments WHERE settlement_id = $1", [settlement]);
                return statusForBalance({ total: 100_000, paid: paid!.n });
              },
            });
          });
        const dispute = () =>
          run(DRIVER, "dispute", async (c) => {
            const { to } = await transition(c, {
              action: "settlement.dispute",
              actor: DRIVER,
              id: settlement,
              reason: "WRONG_AMOUNT",
              set: { disputed_at: "2099-01-10T00:00:00Z", disputed_by: "driver-01", dispute_reason: "WRONG_AMOUNT" },
            });
            return to;
          });
        const paidTimes = () => count(`payments WHERE settlement_id = ${settlement}`);
        const [first, one, second, two, third] = await Promise.allSettled([pay(), dispute(), pay(), dispute(), pay()]);
        // 이의는 1건만 받고, 그 뒤의 지급은 막힌다. 먼저 처리된 지급은 그대로 남는다.
        expect([one, two].filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const pays = [first, second, third];
        for (const r of pays) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "BLOCKED" });
        const before = await paidTimes();
        expect(before).toBe(pays.filter((r) => r.status === "fulfilled").length);
        expect(await statusOf("settlements", settlement)).toBe(before ? "PARTIAL" : "UNPAID");

        // 이의가 끝난 뒤에는 네 번이면 잔액이 0원이 되고 그다음 지급은 거부된다.
        await db.query("UPDATE settlements SET disputed_at = NULL, disputed_by = NULL, dispute_reason = NULL WHERE id = $1", [settlement]);
        const rest = await Promise.allSettled([pay(), pay(), pay(), pay(), pay()]);
        expect(rest.filter((r) => r.status === "fulfilled")).toHaveLength(4 - before);
        expect(await paidTimes()).toBe(4);
        expect(await statusOf("settlements", settlement)).toBe("AWAITING_RECEIPT");
        const steps = await db.query<{ action: string; from_status: string; to_status: string }>(
          "SELECT action, from_status, to_status FROM events WHERE topic = $1 ORDER BY id",
          [`settlement:${settlement}`],
        );
        for (const [i, step] of steps.entries()) {
          expect(step.from_status).toBe(i ? steps[i - 1]!.to_status : "UNPAID");
          if (step.action === "settlement.dispute") expect(step.to_status).toBe(step.from_status);
        }
      });

      test("다음 상태를 정하는 방법이 전이표와 다르면 실행하지 않는다", async () => {
        const settlement = await addSettlement(db, await addDispatch(db, "06", SLOT_08, "SETTLED"));
        const attempt = (command: Pick<Parameters<typeof transition>[1], "action" | "reason" | "decide">) =>
          run(SHIPPER, "x", async (c) => void (await transition(c, { ...command, actor: SHIPPER, id: settlement })));
        await expect(attempt({ action: "settlement.pay" })).rejects.toThrow("decide");
        await expect(attempt({ action: "settlement.pay", decide: () => "COMPLETED" })).rejects.toThrow("COMPLETED");
        await expect(attempt({ action: "settlement.dispute", reason: "WRONG_AMOUNT", decide: () => "PARTIAL" })).rejects.toThrow("decide");
        expect(await statusOf("settlements", settlement)).toBe("UNPAID");
      });

      test("요청 번호가 비어 있으면 거부한다", async () => {
        for (const key of ["", "  "]) await expect(run(SHIPPER, "x", async () => "x", key)).rejects.toMatchObject({ code: "INVALID" });
      });

      test("같은 번호의 요청이 겹쳐 들어와도 한 번만 처리하고 같은 결과를 준다", async () => {
        const id = await addOrder(db);
        const key = randomUUID();
        const close = () => run(SHIPPER, `close ${id}`, async (c) => (await transition(c, { action: "order.close", actor: SHIPPER, id })).to, key);
        expect(await Promise.all(Array.from({ length: 5 }, close))).toEqual(Array(5).fill("CLOSED"));
        expect(await count(`events WHERE order_id = ${id}`)).toBe(1);
        await expect(run(SHIPPER, "다른 요청", async () => "x", key)).rejects.toMatchObject({ code: "INVALID" });
      });

      test("실패한 요청은 같은 번호로 다시 시도할 수 있다", async () => {
        const key = randomUUID();
        await expect(run(SHIPPER, "x", () => Promise.reject(new Error("끊김")), key)).rejects.toThrow("끊김");
        await expect(run(SHIPPER, "x", async () => "성공", key)).resolves.toBe("성공");
      });
    });

    test("큰 정수를 숫자로 돌려준다", async () => {
      expect(await db.query("SELECT 5::bigint AS n")).toEqual([{ n: 5 }]);
    });

    test("변경이 실패하면 기록도 되돌리고 알리지 않는다", async () => {
      const heard = vi.fn();
      const stop = subscribe(heard);
      const before = await count("events");

      await expect(
        mutate(db, async (_tx, emit) => {
          await note(emit, "rolled-back");
          throw new Error("실패");
        }),
      ).rejects.toThrow("실패");
      expect(await count("events")).toBe(before);
      expect(heard).not.toHaveBeenCalled();

      await mutate(db, (_tx, emit) => note(emit, "saved"));
      expect(await count("events")).toBe(before + 1);
      expect(heard).toHaveBeenCalledOnce();
      stop();
    });

    test("한 화면의 실패가 저장이나 다른 화면에 영향을 주지 않는다", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const heard = vi.fn();
      const stops = [
        subscribe(() => {
          throw new Error("끊긴 화면");
        }),
        subscribe(heard),
      ];
      await expect(mutate(db, async (_tx, emit) => (await note(emit, "isolated"), "저장됨"))).resolves.toBe("저장됨");
      expect(heard).toHaveBeenCalledOnce();
      expect(log).toHaveBeenCalledOnce();
      stops.forEach((stop) => stop());
      log.mockRestore();
    });

    test("다시 켜도 마이그레이션과 기본 데이터가 겹치지 않는다", async () => {
      const before = await count("users");
      await migrate(db);
      await seedIfEmpty(db);
      expect(await count("users")).toBe(before);
    });

    // 데이터를 모두 지우므로 마지막에 둔다.
    test("초기화하면 원장까지 처음 상태로 돌아가고 로그인은 유지한다", async () => {
      await db.query("INSERT INTO sessions VALUES ('t', 'service', 'driver-01', '2099-01-01'), ('expired', 'service', 'driver-01', '2000-01-01')");
      expect(await count("ledger_entries")).toBeGreaterThan(0);
      const instance = () => db.query("SELECT id FROM db_instance");
      const before = await instance();
      const heard = vi.fn();
      const stop = subscribe(heard);
      await resetDb(db);
      stop();
      expect(heard).toHaveBeenCalledOnce();
      expect(await instance()).not.toEqual(before);
      for (const table of ["ledger_entries", "orders", "events"]) expect(await count(table), table).toBe(0);
      expect(await count("users")).toBe(16);
      expect(await db.query("SELECT token_hash, user_id FROM sessions")).toEqual([{ token_hash: "t", user_id: "driver-01" }]);
      // 새로 만든 DB도 똑같이 막는다.
      await addDispatch(db, "01", SLOT_08, "CONFIRMED");
      await expect(addDispatch(db, "01", SLOT_08, "CONFIRMED")).rejects.toMatchObject(OVERLAP);
    });
  });
}
