"use client";

import { useState } from "react";
import { ALLOWED_DISTANCE_M, EVIDENCE_LABELS, LOCATION_LABELS, judgeReport, virtualPosition, type Evidence, type ReportLocation } from "@/domain/report";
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

/**
 * 증빙이 빠졌으면 보내지 않고 무엇이 빠졌는지 알려 준다. 위치가 정상이 아니면 보고를 받고, 관리자가 판정한다고 미리 알려 준다.
 * 서버는 이 화면을 믿지 않고, 증빙이 빠진 보고가 오면 '확인 필요'로 분류한다.
 */
export function ReportForm({ dispatchId, orderId }: { dispatchId: number; orderId: number }) {
  const { run, busy, error } = useCommand("driver", "dispatch.report");
  const [location, setLocation] = useState<ReportLocation>("ARRIVED");
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [tried, setTried] = useState(false);
  const missing = EVIDENCE.filter((v) => !evidence.includes(v));
  const normal = judgeReport(LOCATIONS.find((l) => l.value === location)!.distance, evidence) === "REPORTED";

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (missing.length > 0) return;
        void run({ id: dispatchId, location, evidence: EVIDENCE }, () => `/orders/${orderId}`);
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
      <Notice role="status" tone={normal || missing.length > 0 ? "info" : "attention"}>
        {missing.length > 0
          ? "하차 사진과 계량표를 모두 첨부해야 완료 보고를 제출할 수 있습니다."
          : normal
            ? "보고하면 배출자가 완료를 확인합니다."
            : `허용 거리(${ALLOWED_DISTANCE_M}m)를 벗어났거나 위치 확인에 실패했습니다. 보고는 접수되며 관리자가 첨부 증빙을 확인해 정상 처리 여부를 판정합니다.`}
      </Notice>
      {tried && missing.length > 0 && (
        <p className="rounded-xl bg-alert-soft p-3 text-sm font-semibold text-alert-ink" role="alert">
          빠진 증빙: {missing.map((v) => EVIDENCE_LABELS[v]).join(", ")}. 첨부한 뒤 다시 눌러 주세요.
        </p>
      )}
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
