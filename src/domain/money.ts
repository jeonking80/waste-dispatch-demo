import type { Status } from "./status";

export interface Balance {
  /** 원장 합계(운송료 + 조정) */
  total: number;
  /** 취소하지 않은 지급의 합계 */
  paid: number;
}

export const remainingOf = ({ total, paid }: Balance) => total - paid;

/** 잔액에 맞는 정산 상태 */
export function statusForBalance(balance: Balance): Exclude<Status<"settlement">, "COMPLETED"> {
  const remaining = remainingOf(balance);
  if (remaining < 0) throw new Error("지급 합계가 정산 금액보다 큽니다.");
  if (remaining === 0) return "AWAITING_RECEIPT";
  return balance.paid > 0 ? "PARTIAL" : "UNPAID";
}

export function paymentProblem(amount: number, balance: Balance): string | null {
  if (!Number.isSafeInteger(amount) || amount < 1) return "지급 금액은 1원 이상의 정수로 입력해 주세요.";
  if (amount > remainingOf(balance)) return "잔액보다 많이 지급할 수 없습니다.";
  return null;
}

export function adjustmentProblem(amount: number, balance: Balance): string | null {
  if (!Number.isSafeInteger(amount) || amount === 0) return "조정 금액은 0이 아닌 정수로 입력해 주세요.";
  if (balance.total + amount < balance.paid) return "이미 지급한 금액보다 적게 조정할 수 없습니다.";
  if (!Number.isSafeInteger(balance.total + amount)) return "조정 금액이 너무 큽니다.";
  return null;
}
