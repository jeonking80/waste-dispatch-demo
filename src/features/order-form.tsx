"use client";

import { useState } from "react";
import type { Role } from "@/domain/actor";
import { TONNAGES, WASTE_TYPES } from "@/domain/catalog";
import { SLOTS, SLOT_IDS, hasStarted, type Slot } from "@/domain/schedule";
import type { Site } from "@/server/queries";
import { FIELD, PRIMARY_BUTTON } from "@/ui/styles";
import { orderPath } from "./order-path";
import { useCommand } from "@/ui/use-command";

interface Props {
  role: Role;
  loading: Site[];
  unloading: Site[];
  /** 등록할 수 있는 가장 가까운 시간대 */
  first: { date: string; slot: Slot };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

const siteOptions = (sites: Site[]) =>
  sites.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name} · {s.zone}권역
    </option>
  ));

export function OrderForm({ role, loading, unloading, first }: Props) {
  const { run, busy, error } = useCommand(role, "order.create");
  const [date, setDate] = useState(first.date);
  const [chosen, setChosen] = useState(first.slot);
  // 날짜를 바꾸거나 화면을 열어 둔 사이에 고른 시간대가 지났으면 가장 가까운 시간대로 바꾼다.
  const slot = hasStarted(date, chosen, first) ? first.slot : chosen;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name));
    const number = (name: string) => Number(form.get(name));
    void run(
      {
        loadingSiteId: text("loading"),
        unloadingSiteId: text("unloading"),
        wasteType: text("waste"),
        tonnage: number("tonnage"),
        date,
        slot,
        fare: number("fare"),
        count: number("count"),
      },
      (id) => orderPath(role, id as number),
    );
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <Field label="상차지">
        <select className={FIELD} name="loading">
          {siteOptions(loading)}
        </select>
      </Field>
      <Field label="하차지">
        <select className={FIELD} name="unloading">
          {siteOptions(unloading)}
        </select>
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="폐기물 종류">
          <select className={FIELD} name="waste">
            {Object.entries(WASTE_TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="톤수">
          <select className={FIELD} name="tonnage">
            {TONNAGES.map((t) => (
              <option key={t} value={t}>
                {t}톤
              </option>
            ))}
          </select>
        </Field>
        <Field label="운행 날짜">
          <input className={FIELD} type="date" value={date} min={first.date} required onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="시간대">
          <select className={FIELD} value={slot} onChange={(e) => setChosen(Number(e.target.value) as Slot)}>
            {SLOT_IDS.map((id) => (
              <option key={id} value={id} disabled={hasStarted(date, id, first)}>
                {SLOTS[id].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="필요 대수">
          <input className={FIELD} type="number" name="count" min={1} max={10} defaultValue={1} required />
        </Field>
        <Field label="1대당 운송료(원)">
          <input className={FIELD} type="number" name="fare" min={1} max={10_000_000} defaultValue={250_000} required />
        </Field>
      </div>
      <button className={PRIMARY_BUTTON} disabled={busy}>
        주문 등록
      </button>
      {error && (
        <p className="text-sm text-red-800" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
