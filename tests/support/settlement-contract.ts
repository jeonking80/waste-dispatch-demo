import { describe, expect, test } from "vitest";
import { setClock } from "@/server/clock";
import { allowedActions } from "@/server/commands/transition";
import { resetDb } from "@/server/db/reset";
import type { Db } from "@/server/db/types";
import { findDriverAccount, listAccountReviews, listActivity, listApplicants, listLedger, listPayments, listSettlements } from "@/server/queries";
import { ADMIN, driver, flowSetup, shipper } from "./flow-setup";
import { reconcile } from "./reconcile";

/** 일부 지급, 이의, 연체, 계좌와 회원 심사. 두 DB에서 똑같이 실행한다. */
export function settlementContract(name: string, open: () => Promise<Db>, { rounds }: { rounds: number }) {
  describe(`정산과 심사: ${name}`, () => {
    const { db, send, order, offered, settled, settlementOf, pay, dispute, resolve, noticesOf } = flowSetup(open);

    test("시나리오 4: 모두 지급한 뒤 이의를 내면 원장에 추가 금액을 더하고, 늘어난 잔액을 지급하면 정산이 끝난다", async () => {
      const me = driver("01");
      const id = await settled(me);
      expect(await pay(id, 250_000)).toBe("AWAITING_RECEIPT");
      await dispute(me, id, "WRONG_QUANTITY");
      await expect(send(me, "settlement.receive", { id })).rejects.toMatchObject({ code: "BLOCKED" });
      expect(await resolve(id, "AMOUNT_CORRECTED", { amount: 20_000 })).toBe("PARTIAL");
      expect(await settlementOf(id)).toMatchObject({ total: 270_000, paid: 250_000, disputedBy: null });
      expect(await listLedger(db, id)).toMatchObject([{ kind: "FARE", amount: 250_000 }, { kind: "ADJUSTMENT", amount: 20_000, reason: "WRONG_QUANTITY" }]);
      await expect(pay(id, 20_001)).rejects.toMatchObject({ code: "INVALID" });
      expect(await pay(id, 20_000)).toBe("AWAITING_RECEIPT");
      await send(me, "settlement.receive", { id });
      expect(await settlementOf(id)).toMatchObject({ status: "COMPLETED", total: 270_000, paid: 270_000 });
      await reconcile(db);
    });

    test("이의를 처리하는 동안에는 지급할 수 없고, 처리하면 다시 지급할 수 있다", async () => {
      const me = driver("01");
      const id = await settled(me);
      const canPay = async () => (await allowedActions(db, shipper("a"), "settlement", id)).includes("settlement.pay");
      for (const paid of [0, 100_000]) {
        if (paid) await pay(id, paid);
        expect(await canPay()).toBe(true);
        await dispute(me, id, "WRONG_QUANTITY");
        expect(await canPay()).toBe(false);
        // 잔액을 넘는 금액이어도 이의가 먼저 막는다. 막힌 지급은 아무것도 남기지 않는다.
        for (const amount of [1, 250_000 - paid, 900_000]) await expect(pay(id, amount)).rejects.toMatchObject({ code: "BLOCKED", message: "이의를 처리한 뒤에 지급할 수 있습니다." });
        expect(await settlementOf(id)).toMatchObject({ total: 250_000, paid, disputedBy: "기사 01" });
        await resolve(id, "NO_GROUND");
      }
      // 처리하기 전에 다 지급해 버릴 수 없으므로 감액 조정이 막히지 않는다.
      await dispute(me, id, "WRONG_QUANTITY");
      expect(await resolve(id, "AMOUNT_CORRECTED", { amount: -20_000 })).toBe("PARTIAL");
      expect(await pay(id, 130_000)).toBe("AWAITING_RECEIPT");
      await reconcile(db);
    });

    test("이의 제기와 지급이 겹치면 지급은 먼저 끝나거나 막히고, 이의는 늘 남는다", { timeout: 60_000 }, async () => {
      const me = driver("01");
      for (let round = 0; round < rounds; round++) {
        const id = await settled(me);
        const [paying, disputing] = await Promise.allSettled([pay(id, 250_000), dispute(me, id)]);
        expect(disputing.status, `${round}판`).toBe("fulfilled");
        if (paying.status === "rejected") expect(paying.reason).toMatchObject({ code: "BLOCKED" });
        expect(await settlementOf(id), `${round}판`).toMatchObject({ paid: paying.status === "fulfilled" ? 250_000 : 0, disputedBy: "기사 01" });
        await reconcile(db, `${round}판`);
      }
    });

    test("일부 지급 뒤 이의를 내면 조정 항목으로 감액하고, 잔액을 지급하면 정산이 끝난다", async () => {
      const me = driver("01");
      const id = await settled(me);
      expect(await pay(id, 100_000)).toBe("PARTIAL");
      await dispute(me, id, "WRONG_QUANTITY");
      expect(await settlementOf(id)).toMatchObject({ status: "PARTIAL", disputedBy: "기사 01", disputeReason: "WRONG_QUANTITY" });
      expect(await resolve(id, "AMOUNT_CORRECTED", { amount: -20_000 })).toBe("PARTIAL");
      expect(await settlementOf(id)).toMatchObject({ total: 230_000, paid: 100_000, disputedBy: null, disputeReason: null });
      expect(await listLedger(db, id)).toMatchObject([{ kind: "FARE", amount: 250_000 }, { kind: "ADJUSTMENT", amount: -20_000, reason: "WRONG_QUANTITY" }]);
      await expect(pay(id, 130_001)).rejects.toMatchObject({ code: "INVALID" });
      expect(await pay(id, 130_000)).toBe("AWAITING_RECEIPT");
      await send(me, "settlement.receive", { id });
      expect((await settlementOf(id)).status).toBe("COMPLETED");
      await expect(dispute(me, id)).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      expect((await noticesOf(shipper("a"))).slice(-3)).toEqual(["받는 쪽이 정산에 이의를 냈습니다.", "관리자가 이의를 처리했습니다. 남은 금액을 확인해 주세요.", "수령이 확인되어 정산이 끝났습니다."]);
      await reconcile(db);
    });

    test("이의는 한 번에 1건이고, 처리하는 3가지 방법에 따라 잔액과 상태를 다시 계산한다", async () => {
      const me = driver("01");
      const id = await settled(me);
      await pay(id, 250_000);
      for (const who of [shipper("b"), driver("02"), ADMIN]) await expect(dispute(who, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(send(me, "settlement.dispute", { id })).rejects.toMatchObject({ code: "INVALID_REASON" });
      await expect(resolve(id, "NO_GROUND")).rejects.toMatchObject({ code: "BLOCKED" });
      await dispute(me, id, "NOT_RECEIVED");
      await expect(dispute(shipper("a"), id)).rejects.toMatchObject({ code: "BLOCKED" });
      await expect(send(me, "settlement.receive", { id })).rejects.toMatchObject({ code: "BLOCKED" });
      await expect(send(me, "settlement.resolve", { id, reason: "NO_GROUND" }, "admin")).rejects.toMatchObject({ code: "FORBIDDEN" });

      // 이미 지급한 금액보다 적게 조정하거나, 금액과 지급 번호 없이 처리할 수 없다. 거부된 처리는 이의를 닫지 않는다.
      for (const amount of [-1, 0, undefined]) await expect(resolve(id, "AMOUNT_CORRECTED", { amount })).rejects.toMatchObject({ code: "INVALID" });
      const other = await settled(driver("02"));
      await pay(other, 1_000);
      const [foreign] = await listPayments(db, other);
      for (const paymentId of [undefined, 999, foreign!.id]) await expect(resolve(id, "PAYMENT_VOIDED", { paymentId })).rejects.toMatchObject({ code: "INVALID" });
      expect(await settlementOf(id)).toMatchObject({ total: 250_000, paid: 250_000, status: "AWAITING_RECEIPT", disputedBy: "기사 01" });

      const [payment] = await listPayments(db, id);
      expect(await resolve(id, "PAYMENT_VOIDED", { paymentId: payment!.id })).toBe("UNPAID");
      expect(await listPayments(db, id)).toMatchObject([{ amount: 250_000, voidReason: "NOT_RECEIVED" }]);
      await pay(id, 50_000);
      await dispute(shipper("a"), id);
      await expect(resolve(id, "PAYMENT_VOIDED", { paymentId: payment!.id })).rejects.toMatchObject({ code: "INVALID" }); // 이미 취소한 지급
      expect(await resolve(id, "NO_GROUND")).toBe("PARTIAL");
      expect(await settlementOf(id)).toMatchObject({ total: 250_000, paid: 50_000 });
      // 지급한 금액까지 줄이면 수령 확인만 남고, 늘리면 다시 지급할 금액이 생긴다.
      await dispute(me, id);
      expect(await resolve(id, "AMOUNT_CORRECTED", { amount: -200_000 })).toBe("AWAITING_RECEIPT");
      await dispute(me, id);
      expect(await resolve(id, "AMOUNT_CORRECTED", { amount: 30_000 })).toBe("PARTIAL");
      expect(await settlementOf(id)).toMatchObject({ total: 80_000, paid: 50_000 });
      await reconcile(db);
    });

    test("소속 업체가 받는 정산은 관리자가 수령 확인과 이의 제기를 대신한다", async () => {
      const member = driver("08", "carrier-1");
      const id = await settled(member);
      expect(await settlementOf(id)).toMatchObject({ payee: "가운수(가상)", driver: "기사 08", account: "가상 계좌 carrier-1" });
      expect(await listSettlements(db, member)).toEqual([]);
      await pay(id, 250_000);
      await expect(send(member, "settlement.receive", { id })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await dispute(ADMIN, id, "NOT_RECEIVED");
      await expect(send(ADMIN, "settlement.receive", { id })).rejects.toMatchObject({ code: "BLOCKED" });
      await resolve(id, "NO_GROUND");
      await send(ADMIN, "settlement.receive", { id });
      expect((await settlementOf(id)).status).toBe("COMPLETED");
      expect((await noticesOf(member)).filter((m) => m.includes("지급") || m.includes("이의"))).toEqual([]);
    });

    test("지급 예정일이 지나고 잔액이 남았을 때만 연체로 표시한다", async () => {
      const id = await settled(driver("01"));
      const overdue = async () => (await listSettlements(db, shipper("a"), id))[0]!.overdue;
      setClock(new Date("2026-12-31T23:59:00+09:00"));
      expect(await overdue()).toBe(false);
      setClock(new Date("2027-01-01T00:00:00+09:00"));
      expect(await overdue()).toBe(true);
      await pay(id, 1_000);
      expect(await overdue()).toBe(true);
      await pay(id, 249_000);
      expect(await overdue()).toBe(false);
    });

    test("계좌 변경은 승인 전까지 기존 계좌를 쓰고, 승인하면 잔액이 남은 정산과 다음 정산 1건에 표시한다", async () => {
      const me = driver("01");
      const OLD = "가상 계좌 driver-01";
      const NEW = "가상 계좌 driver-01 (2번째)";
      const unpaid = await settled(me);
      const paid = await settled(me);
      await pay(paid, 250_000);
      await send(me, "account.request", {});
      await expect(send(me, "account.request", {})).rejects.toMatchObject({ code: "BLOCKED" });
      expect(await findDriverAccount(db, me.id!)).toMatchObject({ current: OLD, review: NEW });
      await pay(unpaid, 1_000);
      expect((await listPayments(db, unpaid))[0]!.account).toBe(OLD);

      const [review] = await listAccountReviews(db);
      await expect(send(me, "account.approve", { id: review!.reviewId }, "admin")).rejects.toMatchObject({ code: "FORBIDDEN" });
      await send(ADMIN, "account.approve", { id: review!.reviewId });
      await expect(send(ADMIN, "account.approve", { id: review!.reviewId })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      expect(await settlementOf(unpaid)).toMatchObject({ accountChanged: true, account: NEW });
      expect(await settlementOf(paid)).toMatchObject({ accountChanged: false });
      expect((await noticesOf(shipper("a"))).at(-1)).toBe("받는 쪽의 계좌가 바뀌었습니다. 지급하기 전에 확인해 주세요.");
      expect((await noticesOf(me)).at(-1)).toBe("계좌 변경이 승인됐습니다. 앞으로 새 계좌로 지급됩니다.");
      expect((await settlementOf(await settled(me))).accountChanged).toBe(true);
      expect((await settlementOf(await settled(me))).accountChanged).toBe(false);
      expect((await settlementOf(await settled(driver("02")))).accountChanged).toBe(false);

      await pay(unpaid, 249_000);
      expect((await listPayments(db, unpaid)).map((p) => p.account)).toEqual([OLD, NEW]);
      expect((await settlementOf(unpaid)).accountChanged).toBe(true); // 정산이 끝날 때까지 유지한다
      await send(me, "settlement.receive", { id: unpaid });
      expect((await settlementOf(unpaid)).accountChanged).toBe(false);

      // 기존 계좌로 다 지급한 뒤 그 지급을 취소하면 새 계좌로 다시 지급해야 하므로 표시한다.
      await dispute(me, paid, "NOT_RECEIVED");
      await resolve(paid, "PAYMENT_VOIDED", { paymentId: (await listPayments(db, paid))[0]!.id });
      expect(await settlementOf(paid)).toMatchObject({ status: "UNPAID", accountChanged: true });
      // 뒤늦게 표시할 때도 기록과 알림을 남기고, 이미 표시한 정산에는 다시 남기지 않는다.
      const changes = async () => (await listActivity(db, ADMIN, 100, { entities: ["settlement"] })).filter((e) => e.action === "settlement.accountChanged").length;
      expect(await changes()).toBe(2);
      expect((await noticesOf(shipper("a"))).at(-1)).toBe("받는 쪽의 계좌가 바뀌었습니다. 지급하기 전에 확인해 주세요.");
      await dispute(me, paid);
      await resolve(paid, "NO_GROUND");
      expect(await changes()).toBe(2);

      await send(me, "account.request", {});
      const [again] = await listAccountReviews(db);
      await expect(send(ADMIN, "account.reject", { id: again!.reviewId })).rejects.toMatchObject({ code: "INVALID_REASON" });
      await send(ADMIN, "account.reject", { id: again!.reviewId, reason: "OWNER_MISMATCH" });
      expect(await findDriverAccount(db, me.id!)).toMatchObject({ current: NEW, review: null });
      expect((await noticesOf(me)).at(-1)).toBe("계좌 변경이 반려됐습니다. 사유: 예금주가 다름");
      await reconcile(db);
    });

    test("소속 업체의 계좌는 관리자가 사유를 남기고 바꾸고, 소속 기사와 승인 전 기사는 계좌 변경을 요청할 수 없다", async () => {
      const id = await settled(driver("08", "carrier-1"));
      const change = (body: object, by = ADMIN) => send(by, "account.changeForOrg", { orgId: "carrier-1", reason: "ORG_REQUEST", ...body }, "admin");
      for (const who of [driver("08", "carrier-1"), driver("12", null, false), shipper("a")]) await expect(send(who, "account.request", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(change({}, shipper("a"))).rejects.toMatchObject({ code: "FORBIDDEN" });
      for (const reason of [undefined, "직접 쓴 글"]) await expect(change({ reason })).rejects.toMatchObject({ code: "INVALID_REASON" });
      for (const orgId of ["shipper-a", "없음"]) await expect(change({ orgId })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await change({});
      expect(await settlementOf(id)).toMatchObject({ accountChanged: true, account: "가상 계좌 carrier-1 (2번째)" });
      expect((await settlementOf(await settled(driver("09", "carrier-1")))).accountChanged).toBe(true);
      expect((await settlementOf(await settled(driver("08", "carrier-1")))).accountChanged).toBe(false);
      expect((await settlementOf(await settled(driver("10", "carrier-2")))).accountChanged).toBe(false);
      expect((await listActivity(db, ADMIN, 50)).find((e) => e.action === "account.changeForOrg")).toMatchObject({ target: "가상 계좌 carrier-1 (2번째)", reason: "ORG_REQUEST", actor: "관리자 01" });
    });

    test("승인한 기사만 그 뒤의 제안을 받고, 반려하면 사유를 알린다", async () => {
      const values = { loadingSiteId: "loading-02", tonnage: 25 };
      const target = { id: "driver-12" };
      expect(await offered(await order(values))).not.toContain("12");
      expect(await listApplicants(db)).toMatchObject([{ driverId: "driver-12", driver: "기사 12", tonnage: 25 }]);
      await expect(send(driver("12", null, false), "member.approve", target, "admin")).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(send(ADMIN, "member.reject", target)).rejects.toMatchObject({ code: "INVALID_REASON" });
      await expect(send(ADMIN, "member.approve", { id: "없음" })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await send(ADMIN, "member.approve", target);
      await expect(send(ADMIN, "member.reject", { ...target, reason: "DOCUMENT_MISSING" })).rejects.toMatchObject({ code: "ALREADY_HANDLED" });
      expect(await listApplicants(db)).toEqual([]);
      expect(await offered(await order(values))).toContain("12");
      expect((await noticesOf(driver("12")))[0]).toBe("가입이 승인됐습니다. 이제 제안을 받을 수 있습니다.");

      await resetDb(db);
      await send(ADMIN, "member.reject", { ...target, reason: "DOCUMENT_MISSING" });
      expect(await offered(await order(values))).not.toContain("12");
      expect(await noticesOf(driver("12"))).toEqual(["가입이 반려됐습니다. 사유: 서류 부족"]);
    });

    test("계좌 승인과 완료 확인(정산 확정), 지급, 이의 처리가 겹쳐도 '계좌 변경됨'이 빠지지 않는다", { timeout: 60_000 }, async () => {
      const me = driver("01");
      for (let round = 0; round < rounds; round++) {
        const open = await settled(me);
        const full = await settled(me);
        await pay(full, 250_000);
        await dispute(me, full, "NOT_RECEIVED");
        const [payment] = await listPayments(db, full);
        const reported = await settled(me, "REPORTED");
        await send(me, "account.request", {});
        const [review] = await listAccountReviews(db);
        const [fresh] = await Promise.all([
          send(shipper("a"), "dispatch.confirm", { id: reported }),
          pay(open, 1_000),
          send(ADMIN, "account.approve", { id: review!.reviewId }),
          resolve(full, "PAYMENT_VOIDED", { paymentId: payment!.id }),
        ]);
        for (const id of [open, full, fresh as number]) expect(await settlementOf(id), `${round}판`).toMatchObject({ accountChanged: true });
        await reconcile(db, `${round}판`);
      }
    });
  });
}
