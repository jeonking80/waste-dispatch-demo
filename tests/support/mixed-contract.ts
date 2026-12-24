import { describe, expect, test } from "vitest";
import type { Actor } from "@/domain/actor";
import type { CommandName } from "@/domain/activity";
import { now, setClock } from "@/server/clock";
import { resetDb } from "@/server/db/reset";
import type { Db } from "@/server/db/types";
import { listNominees } from "@/server/matching";
import { listAccountReviews, listSettlements } from "@/server/queries";
import { expireOrders } from "@/server/sweep";
import { ADMIN, MORNING, NORMAL, ORDER, START, driver, flowSetup, shipper } from "./flow-setup";
import { reconcile } from "./reconcile";

/** 여러 업무를 무작위로 동시에 섞은 뒤 자리 수, 상태, 금액을 대조한다. 두 DB에서 똑같이 실행한다. */
export function mixedContract(name: string, open: () => Promise<Db>) {
  describe(`혼합: ${name}`, () => {
    const { db, send, order, settled, settlementOf, pay, dispute, resolve } = flowSetup(open);

    /** 정산 1건이나 계좌에 지금 해 볼 만한 일 하나를 고른다. 그 사이 다른 요청이 먼저 처리돼 거부될 수 있다. */
    type Pick = <T>(items: readonly T[]) => T;
    const settlementSteps = async (pick: Pick): Promise<(() => [Actor, CommandName, object])[]> => {
      const settlements = await db.query<{ id: number; status: string; payee: string | null; disputed: boolean; payment: number | null }>(
        `SELECT s.id, s.status, s.payee_user_id AS payee, s.disputed_at IS NOT NULL AS disputed,
           (SELECT max(p.id) FROM payments p WHERE p.settlement_id = s.id AND p.voided_at IS NULL) AS payment FROM settlements s WHERE s.status <> 'COMPLETED' ORDER BY s.id`,
      );
      const amounts = new Map((await listSettlements(db, ADMIN)).map((s) => [s.id, s.total - s.paid]));
      const reviews = await listAccountReviews(db);
      const steps: (() => [Actor, CommandName, object])[] = [
        () => [as(pick(["driver-01", "driver-02"])), "account.request", {}],
        () => [ADMIN, "account.changeForOrg", { orgId: "carrier-1", reason: "ORG_REQUEST" }],
        ...reviews.flatMap(({ reviewId: id }) => [
          (): [Actor, CommandName, object] => [ADMIN, "account.approve", { id }],
          (): [Actor, CommandName, object] => [ADMIN, "account.reject", { id, reason: "UNREADABLE" }],
        ]),
      ];
      if (!settlements.length) return steps;
      const onSettlement = (): [Actor, CommandName, object] => {
        const { id, status, payee, disputed, payment } = pick(settlements);
        const receiver = payee ? as(payee) : ADMIN;
        if (disputed && pick([true, true, false])) {
          return [ADMIN, "settlement.resolve", { id, ...pick([{ reason: "AMOUNT_CORRECTED", amount: pick([-10_000, 7_000]) }, { reason: "PAYMENT_VOIDED", paymentId: payment }, { reason: "NO_GROUND" }]) }];
        }
        if (pick([true, false, false])) return [pick([shipper("a"), receiver]), "settlement.dispute", { id, reason: pick(["WRONG_AMOUNT", "NOT_RECEIVED"]) }];
        if (status === "AWAITING_RECEIPT") return [receiver, "settlement.receive", { id }];
        const remaining = amounts.get(id)!;
        return [shipper("a"), "settlement.pay", { id, amount: pick([remaining, Math.ceil(remaining / 2), 30_000]) }];
      };
      return [...steps, ...Array<typeof onSettlement>(12).fill(onSettlement)];
    };
    const as = (id: string) => driver(id.slice(-2));
    /** 동시에 일어난 일 때문에 거부될 수 있는 이유. 금액은 다른 지급이나 조정이 먼저 처리되면 맞지 않게 된다. */
    const expectRefusal = (reason: { code?: string }, action?: CommandName) =>
      expect(["ALREADY_HANDLED", "BLOCKED", "FORBIDDEN", ...(action === "settlement.pay" || action === "settlement.resolve" ? ["INVALID"] : [])], String(reason)).toContain(reason.code);
    /** 무작위로 고르되 시험할 때마다 순서가 같다. */
    const picker = (seed: number): Pick => (items) => items[(seed = (seed * 48271) % 2147483647) % items.length]!;

    /** 남은 배차와 정산을 모두 끝까지 처리하고 금액을 대조한다. */
    const finishAll = async (at: string) => {
      setClock(new Date("2026-12-25T18:00:00+09:00")); // 모든 시간대가 지난 뒤
      await expireOrders(db);
      const NEXT: Record<string, [CommandName, Actor | "driver", object?]> = {
        CONFIRMED: ["dispatch.start", "driver"], IN_PROGRESS: ["dispatch.report", "driver", NORMAL], REWORK: ["dispatch.report", "driver", NORMAL],
        REPORTED: ["dispatch.confirm", shipper("a")], NEEDS_REVIEW: ["dispatch.approve", ADMIN, { reason: "LOCATION_ERROR" }], VERIFIED: ["dispatch.settle", ADMIN],
      };
      for (;;) {
        const left = await db.query<{ id: number; driver_id: string; status: string }>("SELECT id, driver_id, status FROM dispatches WHERE status NOT IN ('CANCELLED', 'SETTLED')");
        if (!left.length) break;
        for (const { id, driver_id, status } of left) {
          const [action, who, body] = NEXT[status]!;
          await send(who === "driver" ? as(driver_id) : who, action, { id, ...body });
        }
      }
      for (const { id, payee } of await db.query<{ id: number; payee: string | null }>("SELECT id, payee_user_id AS payee FROM settlements WHERE status <> 'COMPLETED' ORDER BY id")) {
        const receiver = payee ? as(payee) : ADMIN;
        if (!(await settlementOf(id)).disputedBy) await dispute(receiver, id);
        await resolve(id, "AMOUNT_CORRECTED", { amount: 1_000 * id });
        const { total, paid } = await settlementOf(id);
        if (total - paid > 1) await pay(id, Math.floor((total - paid) / 2));
        await pay(id, total - (await settlementOf(id)).paid);
        await send(receiver, "settlement.receive", { id });
      }
      await reconcile(db, at);
      expect(await db.query("SELECT id, status FROM settlements WHERE status <> 'COMPLETED' UNION ALL SELECT id, status FROM orders WHERE status NOT IN ('DONE', 'CANCELLED')"), at).toEqual([]);
    };

    test("정산과 계좌의 모든 업무가 동시에 몰려도 금액과 상태가 어긋나지 않는다", { timeout: 90_000 }, async () => {
      const pick = picker(11);
      const done = new Set<string>();
      for (let round = 0; round < 4; round++) {
        setClock(MORNING);
        await resetDb(db);
        const verified: number[] = [];
        for (const who of [driver("01"), driver("02"), driver("08", "carrier-1")]) {
          for (let i = 0; i < 2; i++) await settled(who);
          for (let i = 0; i < 3; i++) verified.push(await settled(who, "VERIFIED"));
        }
        for (let step = 0; step < 15; step++) {
          const steps = await settlementSteps(pick);
          const chosen: [Actor, CommandName, object][] = Array.from({ length: 12 }, () => pick(steps)());
          if (step % 3 === 0 && verified.length) chosen.push(...verified.splice(0, 2).map((id): [Actor, CommandName, object] => [ADMIN, "dispatch.settle", { id }]));
          const results = await Promise.allSettled(chosen.map(([who, action, body]) => send(who, action, body)));
          results.forEach((r, i) => (r.status === "rejected" ? expectRefusal(r.reason, chosen[i]![1]) : done.add(chosen[i]![1])));
          await reconcile(db, `${round}판 ${step}단계`);
        }
        await finishAll(`${round}판 마무리`);
      }
      expect([...done].sort()).toEqual(["account.approve", "account.changeForOrg", "account.reject", "account.request", "dispatch.settle", "settlement.dispute", "settlement.pay", "settlement.receive", "settlement.resolve"]);
    });

    test("모든 업무가 동시에 섞여도 자리 수, 상태, 정산이 어긋나지 않는다", { timeout: 90_000 }, async () => {
      const pick = picker(7);
      const done = new Set<string>();
      /** 배차 상태마다 할 수 있는 일. 앞으로 나아가는 일을 더 자주 고른다. */
      type Step = [CommandName, Actor | "driver", object?];
      const STEPS: Record<string, Step[]> = {
        CONFIRMED: [["dispatch.start", "driver"], ["dispatch.start", "driver"], ["dispatch.cancel", "driver", { reason: "HEALTH" }], ["dispatch.cancel", ADMIN, { reason: "ADMIN_DECISION" }]],
        IN_PROGRESS: [["dispatch.report", "driver", NORMAL], ["dispatch.report", "driver", { ...NORMAL, location: "AWAY" }], ["dispatch.revoke", ADMIN, { reason: "ACCIDENT" }]],
        REPORTED: [["dispatch.confirm", shipper("a")], ["dispatch.confirmFor", ADMIN, { reason: "NO_RESPONSE" }], ["dispatch.flag", shipper("a"), { reason: "WRONG_QUANTITY" }]],
        NEEDS_REVIEW: [["dispatch.approve", ADMIN, { reason: "LOCATION_ERROR" }], ["dispatch.requestRework", ADMIN, { reason: "PHOTO_MISSING" }], ["dispatch.revoke", ADMIN, { reason: "NOT_ACCEPTED" }]],
        REWORK: [["dispatch.report", "driver", NORMAL], ["dispatch.revoke", ADMIN, { reason: "NOT_ACCEPTED" }]],
        VERIFIED: [["dispatch.settle", ADMIN]],
      };
      for (let round = 0; round < 12; round++) {
        setClock(MORNING);
        await resetDb(db);
        for (let i = 0; i < 4; i++) await order({ count: pick([1, 2, 3]), slot: pick([1, 1, 2]) });
        for (let step = 0; step < 10; step++) {
          if (step === 8) setClock(START);
          const orders = (await db.query<{ id: number }>("SELECT id FROM orders ORDER BY id")).map((o) => o.id);
          const offers = await db.query<{ id: number; driver_id: string }>("SELECT id, driver_id FROM offers WHERE status = 'PENDING' ORDER BY id");
          const dispatches = await db.query<{ id: number; driver_id: string; status: string }>("SELECT id, driver_id, status FROM dispatches WHERE status NOT IN ('CANCELLED', 'SETTLED') ORDER BY id");
          const run = (who: Actor, action: CommandName, body: object) =>
            send(who, action, body).then(
              () => done.add(action),
              (error) => expectRefusal(error, action),
            );
          const onMoney = await settlementSteps(pick);
          const onDispatch = () => {
            // 아직 한 번도 성공하지 않은 일이 있으면 먼저 고른다. 드문 일이 우연히 빠지지 않게 한다.
            const waiting = dispatches.filter(({ status }) => STEPS[status]!.some(([action]) => !done.has(action)));
            const { id, driver_id, status } = pick(waiting.length ? waiting : dispatches);
            const steps = STEPS[status]!.filter(([action]) => !done.has(action));
            const [action, who, body] = pick(steps.length ? steps : STEPS[status]!);
            return run(who === "driver" ? as(driver_id) : who, action, { id, ...body });
          };
          const onOffer = (action: CommandName) => {
            const { id, driver_id } = pick(offers);
            return run(as(driver_id), action, { id });
          };
          // 지정할 수 있는 기사와 아무 기사를 섞는다. 아무 기사만 고르면 이미 제안을 받은 기사여서 거의 모두 거부된다.
          const nominees = (await Promise.all(orders.map(async (id) => (await listNominees(db, id)).map((n) => ({ id, driverId: n.id }))))).flat();
          const anyDriver = () => `driver-${pick(["01", "02", "03", "04", "05"])}`;
          const actions: (() => Promise<unknown>)[] = Array.from({ length: 12 }, () =>
            pick([
              ...(offers.length ? [...Array(5).fill(() => onOffer("offer.accept")), () => onOffer("offer.decline")] : []),
              ...(dispatches.length ? Array(8).fill(onDispatch) : []),
              () => run(ADMIN, "order.reassign", nominees.length && pick([true, false]) ? pick(nominees) : { id: pick(orders), driverId: anyDriver() }),
              () => run(as(anyDriver()), pick(["vehicle.startBreak", "vehicle.endBreak"] as const), {}),
              ...(step < 8 ? [() => run(shipper("a"), "order.create", { ...ORDER, count: pick([1, 2]), slot: pick([1, 2]) })] : []),
              ...(step > 5 ? [() => run(shipper("a"), "order.close", { id: pick(orders) }), () => run(ADMIN, "order.cancel", { id: pick(orders), reason: "WRONG_ENTRY" })] : []),
              ...(step > 3 ? Array(4).fill(() => run(...pick(onMoney)())) : []),
              () => expireOrders(db),
            ]),
          );
          if (nominees.length && !done.has("order.reassign")) actions.push(() => run(ADMIN, "order.reassign", pick(nominees)));
          await Promise.all(actions.map((act) => act()));

          const rows = await db.query<{ status: string; close_reason: string | null; upcoming: boolean; remaining: number; seats: number; live: number; unfinished: number; pending: number }>(
            `SELECT o.status, o.close_reason, o.starts_at > $1 AS upcoming, o.remaining_count AS remaining, o.required_count - o.remaining_count AS seats,
                    (SELECT count(*) FROM dispatches d WHERE d.order_id = o.id AND d.status <> 'CANCELLED')::int AS live,
                    (SELECT count(*) FROM dispatches d WHERE d.order_id = o.id AND d.status NOT IN ('CANCELLED', 'SETTLED'))::int AS unfinished,
                    (SELECT count(*) FROM offers f WHERE f.order_id = o.id AND f.status = 'PENDING')::int AS pending
             FROM orders o`,
            [now()],
          );
          for (const row of rows) {
            const at = `${round}판 ${step}단계 ${JSON.stringify(row)}`;
            if (row.status !== "CANCELLED") expect(row.seats, at).toBe(row.live); // 자리 수 = 살아 있는 배차 수
            if (row.status === "OPEN") expect(row.remaining, at).toBeGreaterThan(0); // 빈자리가 없으면 모집하지 않는다
            else expect(row.pending, at).toBe(0); // 마감된 주문에 남은 제안이 없다
            if (row.status === "CLOSED" && row.close_reason === "FULL" && row.upcoming) expect(row.remaining, at).toBe(0); // 시작 전에 생긴 빈자리는 다시 모집한다
            if (["DONE", "CANCELLED"].includes(row.status)) expect(row.unfinished, at).toBe(0);
            if (row.status === "CLOSED") expect(row.unfinished, at).toBeGreaterThan(0); // 끝난 주문이 마감 상태로 남지 않는다
          }
          // 대신한 배차는 같은 주문의 취소된 배차이고, 한 번씩만 대신한다.
          expect(
            await db.query(
              `SELECT d.id FROM dispatches d LEFT JOIN dispatches r ON r.id = d.replaces_id AND r.order_id = d.order_id AND r.status = 'CANCELLED'
               WHERE d.replaces_id IS NOT NULL AND r.id IS NULL
               UNION ALL SELECT replaces_id FROM dispatches WHERE replaces_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1`,
            ),
          ).toEqual([]);
          await reconcile(db, `${round}판 ${step}단계`);
        }
        await finishAll(`${round}판 마무리`);
      }
      const everything = [...Object.values(STEPS).flat().map(([action]) => action), "offer.accept", "offer.decline", "order.cancel", "order.close", "order.create", "order.reassign", "vehicle.startBreak", "vehicle.endBreak"];
      expect([...done].filter((a) => !/^(settlement|account)\./.test(a)).sort()).toEqual([...new Set(everything)].sort());
    });
  });
}
