import { expect, test } from "vitest";
import { adjustmentProblem, paymentProblem, statusForBalance } from "@/domain/money";

test("잔액에 맞춰 정산 상태를 정한다", () => {
  expect(statusForBalance({ total: 100, paid: 0 })).toBe("UNPAID");
  expect(statusForBalance({ total: 100, paid: 40 })).toBe("PARTIAL");
  expect(statusForBalance({ total: 100, paid: 100 })).toBe("AWAITING_RECEIPT");
  // 조정으로 받을 금액이 0원이 되면 지급분이 없어도 수령 확인만 남는다.
  expect(statusForBalance({ total: 0, paid: 0 })).toBe("AWAITING_RECEIPT");
  expect(() => statusForBalance({ total: 100, paid: 101 })).toThrow();
});

test.each([1, 60])("잔액 안의 지급 %s원은 받는다", (amount) => expect(paymentProblem(amount, { total: 100, paid: 40 })).toBeNull());
test.each([0, -1, 61, 1.5, NaN, Infinity, 2 ** 53])("지급 %s원은 거부한다", (amount) =>
  expect(paymentProblem(amount, { total: 100, paid: 40 })).not.toBeNull(),
);

test.each([-60, 1, 5000])("조정 %s원은 받는다", (amount) => expect(adjustmentProblem(amount, { total: 100, paid: 40 })).toBeNull());
test.each([0, -61, 0.5, NaN, Number.MAX_SAFE_INTEGER])("조정 %s원은 거부한다", (amount) =>
  expect(adjustmentProblem(amount, { total: 100, paid: 40 })).not.toBeNull(),
);
