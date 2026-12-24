"use client";

import { useState } from "react";
import { won } from "@/domain/format";
import { paymentProblem } from "@/domain/money";
import { Notice } from "@/ui/parts";
import { FIELD, PRIMARY_BUTTON } from "@/ui/styles";
import { useCommand } from "@/ui/use-command";

/** 남은 금액 안에서 나누어 지급할 수 있다. */
export function PayForm({ id, remaining, disputed }: { id: number; remaining: number; disputed: boolean }) {
  const { run, busy, error } = useCommand("shipper", "settlement.pay");
  const [text, setText] = useState(String(remaining));
  const amount = text === "" ? NaN : Number(text);
  const problem = paymentProblem(amount, { total: remaining, paid: 0 });
  return (
    <form
      className="w-full space-y-3 @lg:max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        void run({ id, amount });
      }}
    >
      {disputed && <Notice>이의를 처리하면서 금액이 바뀔 수 있습니다. 처리된 뒤에 지급하는 것이 좋습니다.</Notice>}
      <label className="block space-y-1">
        <span className="font-semibold">지급할 금액(원)</span>
        <input className={`${FIELD} text-lg font-bold tabular-nums`} type="number" inputMode="numeric" min={1} max={remaining} required value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="text-sm text-ink-soft" role="status">
        {problem ?? (amount < remaining ? `지급하고 나면 ${won(remaining - amount)}이 남습니다.` : "남은 금액을 모두 지급합니다.")}
      </p>
      <button className={PRIMARY_BUTTON} disabled={busy || problem !== null}>
        {problem ? "지급 입력" : `${won(amount)} 지급 입력`}
      </button>
      {error && (
        <p className="text-sm text-alert-ink" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
