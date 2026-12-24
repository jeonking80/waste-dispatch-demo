"use client";

import { useState } from "react";
import { EVIDENCE_LABELS, type Evidence } from "@/domain/report";
import { PRIMARY_BUTTON } from "@/ui/styles";
import { useCommand } from "@/ui/use-command";

const EVIDENCE = Object.keys(EVIDENCE_LABELS) as Evidence[];

// 위치 이상과 증빙 누락은 검수 화면을 만드는 M4에서 고를 수 있게 한다.
export function ReportForm({ dispatchId, orderId }: { dispatchId: number; orderId: number }) {
  const { run, busy, error } = useCommand("driver", "dispatch.report");
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const ready = evidence.length === EVIDENCE.length;

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        void run({ id: dispatchId, location: "ARRIVED", evidence: EVIDENCE.filter((v) => evidence.includes(v)) }, () => `/orders/${orderId}`);
      }}
    >
      <div>
        <h2 className="font-semibold">현재 위치(가상)</h2>
        <p>하차지 도착 · 150m 이내</p>
      </div>
      <fieldset>
        <legend className="font-semibold">증빙</legend>
        {EVIDENCE.map((value) => (
          <label key={value} className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-emerald-800"
              checked={evidence.includes(value)}
              onChange={(e) => setEvidence(e.target.checked ? [...evidence, value] : evidence.filter((v) => v !== value))}
            />
            {EVIDENCE_LABELS[value]} 준비됨
          </label>
        ))}
        <p className="text-sm text-stone-600">시연용이라 파일은 올리지 않습니다. 둘 다 선택하면 보고할 수 있습니다.</p>
      </fieldset>
      <button className={PRIMARY_BUTTON} disabled={busy || !ready}>
        완료 보고
      </button>
      {error && (
        <p className="text-sm text-red-800" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
