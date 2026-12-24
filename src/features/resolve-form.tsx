"use client";

import { useState } from "react";
import { won } from "@/domain/format";
import { adjustmentProblem } from "@/domain/money";
import { CHOICE, FIELD, PRIMARY_BUTTON } from "@/ui/styles";
import { useCommand } from "@/ui/use-command";

interface Props {
  id: number;
  total: number;
  paid: number;
  /** 취소할 수 있는 지급 */
  payments: { id: number; amount: number; paidOn: string }[];
}

type Method = "AMOUNT_CORRECTED" | "PAYMENT_VOIDED" | "NO_GROUND";

/** 이의를 처리하는 3가지 방법 중 하나를 고른다. 고른 방법이 곧 사유로 남는다. */
export function ResolveForm({ id, total, paid, payments }: Props) {
  const { run, busy, error } = useCommand("admin", "settlement.resolve");
  const [method, setMethod] = useState<Method | null>(null);
  const [text, setText] = useState(String(total));
  const [paymentId, setPaymentId] = useState(payments[0]?.id);
  const difference = text === "" ? NaN : Number(text) - total;
  const problem = method === "AMOUNT_CORRECTED" ? adjustmentProblem(difference, { total, paid }) : null;

  const methods: [Method, string][] = [
    ["AMOUNT_CORRECTED", "금액 조정"],
    ...(payments.length ? ([["PAYMENT_VOIDED", "지급 기록 취소"]] as [Method, string][]) : []),
    ["NO_GROUND", "기각"],
  ];
  const detail = method === "AMOUNT_CORRECTED" ? { amount: difference } : method === "PAYMENT_VOIDED" ? { paymentId } : {};
  return (
    <form
      className="w-full space-y-3 rounded-xl border border-slate-300 bg-slate-50 p-4"
      aria-label="이의 처리"
      onSubmit={(e) => {
        e.preventDefault();
        void run({ id, reason: method, ...detail });
      }}
    >
      <fieldset className="space-y-2">
        <legend className="pb-2 font-semibold">처리 방법</legend>
        {methods.map(([value, label]) => (
          <label key={value} className={CHOICE}>
            <input type="radio" name="method" className="size-5 accent-brand" checked={method === value} onChange={() => setMethod(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      {method === "AMOUNT_CORRECTED" && (
        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="font-semibold">조정한 뒤의 정산 금액(원)</span>
            <input className={FIELD} type="number" inputMode="numeric" min={paid} required value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <p className="text-sm text-ink-soft" role="status">
            {Number.isNaN(difference) || difference === 0
              ? `지금 정산 금액은 ${won(total)}입니다. 바꿀 금액을 입력해 주세요.`
              : (problem ?? `조정 항목 ${difference > 0 ? "+" : ""}${won(difference)}을 추가합니다. 남은 금액은 ${won(total + difference - paid)}이 됩니다.`)}
          </p>
        </div>
      )}
      {method === "PAYMENT_VOIDED" && (
        <label className="block space-y-1">
          <span className="font-semibold">취소할 지급</span>
          <select className={FIELD} value={paymentId} onChange={(e) => setPaymentId(Number(e.target.value))}>
            {payments.map((p) => (
              <option key={p.id} value={p.id}>
                {p.paidOn} · {won(p.amount)}
              </option>
            ))}
          </select>
        </label>
      )}
      {method === "NO_GROUND" && <p>정산 금액과 지급 기록을 그대로 두고 이의를 닫습니다.</p>}
      <button className={PRIMARY_BUTTON} disabled={busy || !method || problem !== null}>
        이의 처리
      </button>
      {error && (
        <p className="text-sm text-alert-ink" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
