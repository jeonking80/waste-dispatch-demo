"use client";

import { useState } from "react";
import { EVIDENCE_LABELS, LOCATION_LABELS, judgeReport, virtualPosition, type Evidence, type ReportLocation } from "@/domain/report";
import { CameraIcon, PinIcon, PinOffIcon, RouteIcon, TicketIcon } from "@/ui/icons";
import { Notice } from "@/ui/parts";
import { CHOICE, PRIMARY_BUTTON } from "@/ui/styles";
import { useCommand } from "@/ui/use-command";

const LOCATIONS = (Object.keys(LOCATION_LABELS) as ReportLocation[]).map((value) => ({
  value,
  distance: virtualPosition(value, { x: 0, y: 0 })?.distance ?? null,
}));
const EVIDENCE = Object.keys(EVIDENCE_LABELS) as Evidence[];
const EVIDENCE_ICONS = { PHOTO: CameraIcon, TICKET: TicketIcon };
const LOCATION_LOOK = {
  ARRIVED: { Icon: PinIcon, tone: "bg-done text-done-ink" },
  AWAY: { Icon: RouteIcon, tone: "bg-attention text-attention-ink" },
  FAILED: { Icon: PinOffIcon, tone: "bg-alert-soft text-alert-ink" },
};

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
      <fieldset className="space-y-2">
        <legend className="pb-2 text-lg font-bold">현재 위치(가상)</legend>
        {LOCATIONS.map(({ value, distance }) => {
          const { Icon, tone } = LOCATION_LOOK[value];
          return (
            <label key={value} className={CHOICE}>
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
                <Icon className="size-5" />
              </span>
              <span className="flex-1 font-semibold">
                {LOCATION_LABELS[value]}
                {distance !== null && ` · ${distance.toLocaleString("ko-KR")}m`}
              </span>
              <input type="radio" name="location" className="size-5 accent-brand" checked={location === value} onChange={() => setLocation(value)} />
            </label>
          );
        })}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="pb-2 text-lg font-bold">증빙</legend>
        {EVIDENCE.map((value) => {
          const Icon = EVIDENCE_ICONS[value];
          return (
            <label key={value} className={CHOICE}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-waste text-ink-soft">
                <Icon className="size-5" />
              </span>
              <span className="flex-1 font-semibold">{EVIDENCE_LABELS[value]} 준비됨</span>
              <input
                type="checkbox"
                className="size-5 accent-brand"
                checked={evidence.includes(value)}
                onChange={(e) => setEvidence(e.target.checked ? [...evidence, value] : evidence.filter((v) => v !== value))}
              />
            </label>
          );
        })}
        <p className="text-sm text-ink-soft">시연용이라 파일은 올리지 않습니다.</p>
      </fieldset>
      <Notice role="status" tone={normal ? "info" : "attention"}>
        {normal ? "보고하면 배출자가 완료를 확인합니다." : "위치나 증빙이 정상이 아닙니다. 이대로 보고하면 관리자가 먼저 확인합니다."}
      </Notice>
      <button className={PRIMARY_BUTTON} disabled={busy}>
        완료 보고
      </button>
      {error && (
        <p className="text-sm text-alert-ink" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
