"use client";

import { useState } from "react";
import type { Nominee } from "@/server/matching";
import { FIELD, PRIMARY_BUTTON } from "@/ui/styles";
import { useCommand } from "@/ui/use-command";

const PAST = { DECLINED: " · 거절함", CANCELLED: " · 취소함" };

/** 지정한 기사가 수락해야 확정된다. */
export function NominateForm({ orderId, nominees }: { orderId: number; nominees: Nominee[] }) {
  const { run, busy, error } = useCommand("admin", "order.reassign");
  const [chosen, setChosen] = useState("");
  // 고른 기사가 그 사이 목록에서 빠졌으면 다시 고르게 한다.
  const driverId = nominees.some((n) => n.id === chosen) ? chosen : "";
  if (nominees.length === 0) return <p className="text-ink-soft">지금 제안할 수 있는 기사가 없습니다.</p>;

  return (
    <form
      className="space-y-3 @lg:max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        void run({ id: orderId, driverId });
      }}
    >
      <label className="block space-y-1">
        <span className="font-semibold">기사</span>
        <select className={FIELD} value={driverId} onChange={(e) => setChosen(e.target.value)}>
          <option value="">골라 주세요</option>
          {nominees.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name} · {n.zones.map((z) => `${z}권역`).join(", ")}
              {n.past && PAST[n.past]}
            </option>
          ))}
        </select>
      </label>
      <button className={PRIMARY_BUTTON} disabled={busy || !driverId}>
        이 기사에게 제안
      </button>
      {error && (
        <p className="text-sm text-alert-ink" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
