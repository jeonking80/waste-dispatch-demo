"use client";

import { useState } from "react";
import { EVIDENCE_LABELS, LOCATION_LABELS, judgeReport, virtualPosition, type Evidence, type ReportLocation } from "@/domain/report";
import { PRIMARY_BUTTON } from "@/ui/styles";
import { useCommand } from "@/ui/use-command";

const LOCATIONS = (Object.keys(LOCATION_LABELS) as ReportLocation[]).map((value) => ({
  value,
  distance: virtualPosition(value, { x: 0, y: 0 })?.distance ?? null,
}));
const EVIDENCE = Object.keys(EVIDENCE_LABELS) as Evidence[];
const OPTION = "flex min-h-11 items-center gap-3";

/** 위치나 증빙에 문제가 있어도 보고는 막지 않고, 관리자가 확인하게 된다고 미리 알려 준다. */
export function ReportForm({ dispatchId, orderId }: { dispatchId: number; orderId: number }) {
  const { run, busy, error } = useCommand("driver", "dispatch.report");
  const [location, setLocation] = useState<ReportLocation>("ARRIVED");
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const normal = judgeReport(LOCATIONS.find((l) => l.value === location)!.distance, evidence) === "REPORTED";

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        void run({ id: dispatchId, location, evidence: EVIDENCE.filter((v) => evidence.includes(v)) }, () => `/orders/${orderId}`);
      }}
    >
      <fieldset>
        <legend className="font-semibold">현재 위치(가상)</legend>
        {LOCATIONS.map(({ value, distance }) => (
          <label key={value} className={OPTION}>
            <input type="radio" name="location" className="size-5 accent-emerald-800" checked={location === value} onChange={() => setLocation(value)} />
            {LOCATION_LABELS[value]}
            {distance !== null && ` · ${distance.toLocaleString("ko-KR")}m`}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">증빙</legend>
        {EVIDENCE.map((value) => (
          <label key={value} className={OPTION}>
            <input
              type="checkbox"
              className="size-5 accent-emerald-800"
              checked={evidence.includes(value)}
              onChange={(e) => setEvidence(e.target.checked ? [...evidence, value] : evidence.filter((v) => v !== value))}
            />
            {EVIDENCE_LABELS[value]} 준비됨
          </label>
        ))}
        <p className="text-sm text-stone-600">시연용이라 파일은 올리지 않습니다.</p>
      </fieldset>
      <p role="status" className={normal ? "" : "rounded-md bg-amber-100 p-3 text-amber-950"}>
        {normal ? "보고하면 배출자가 완료를 확인합니다." : "위치나 증빙이 정상이 아닙니다. 이대로 보고하면 관리자가 먼저 확인합니다."}
      </p>
      <button className={PRIMARY_BUTTON} disabled={busy}>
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
