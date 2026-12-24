"use client";

import { useState } from "react";
import { TONNAGES, WASTE_TYPES } from "@/domain/catalog";
import { SLOTS, SLOT_IDS, type Slot } from "@/domain/schedule";
import type { Site } from "@/server/queries";
import { FIELD, PRIMARY_BUTTON } from "@/ui/styles";
import { useCommand } from "@/ui/use-command";

interface Props {
  loading: Site[];
  unloading: Site[];
  today: string;
  /** 오늘 이미 시작한 시간대 */
  started: Slot[];
  initial: { date: string; slot: Slot };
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

export function OrderForm({ loading, unloading, today, started, initial }: Props) {
  const { run, busy, error } = useCommand("shipper", "order.create");
  const [date, setDate] = useState(initial.date);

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
        slot: number("slot"),
        fare: number("fare"),
        count: number("count"),
      },
      (id) => `/orders/${id}`,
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
          <input className={FIELD} type="date" value={date} min={today} required onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="시간대">
          <select className={FIELD} name="slot" defaultValue={initial.slot}>
            {SLOT_IDS.map((id) => (
              <option key={id} value={id} disabled={date === today && started.includes(id)}>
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
