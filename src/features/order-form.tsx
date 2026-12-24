"use client";

import { useState } from "react";
import type { Role } from "@/domain/actor";
import { TONNAGES, WASTE_TYPES, type WasteType } from "@/domain/catalog";
import { won } from "@/domain/format";
import { SLOTS, SLOT_IDS, hasStarted, type Slot } from "@/domain/schedule";
import type { Site } from "@/server/queries";
import { ArrowIcon, CalculatorIcon, CalendarIcon, PinIcon, TruckIcon } from "@/ui/icons";
import { Chip } from "@/ui/parts";
import { CARD, FIELD, PRIMARY_BUTTON } from "@/ui/styles";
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
      <span className="font-semibold">{label}</span>
      {children}
    </label>
  );
}

const Group = ({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) => (
  <div className={`${CARD} @container space-y-4`}>
    <h2 className="flex items-center gap-2 text-lg font-bold">
      <span className="text-brand">{icon}</span>
      {title}
    </h2>
    <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">{children}</div>
  </div>
);

const siteOptions = (sites: Site[]) =>
  sites.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name} · {s.zone}권역
    </option>
  ));

const DEFAULT = { count: 1, fare: 250_000 };

const nameOf = (sites: Site[], id: string) => sites.find((s) => s.id === id)?.name;

/** 요약에 보여 줄 지금 입력값 */
function readDraft(form: HTMLFormElement) {
  const data = new FormData(form);
  return {
    loading: String(data.get("loading")),
    unloading: String(data.get("unloading")),
    waste: data.get("waste") as WasteType,
    tonnage: Number(data.get("tonnage")),
    fare: Number(data.get("fare")),
    count: Number(data.get("count")),
  };
}

export function OrderForm({ role, loading, unloading, first }: Props) {
  const { run, busy, error } = useCommand(role, "order.create");
  const [date, setDate] = useState(first.date);
  const [chosen, setChosen] = useState(first.slot);
  const [draft, setDraft] = useState<ReturnType<typeof readDraft>>({
    loading: loading[0]!.id,
    unloading: unloading[0]!.id,
    waste: Object.keys(WASTE_TYPES)[0] as WasteType,
    tonnage: TONNAGES[0],
    ...DEFAULT,
  });
  // 날짜를 바꾸거나 화면을 열어 둔 사이에 고른 시간대가 지났으면 가장 가까운 시간대로 바꾼다.
  const slot = hasStarted(date, chosen, first) ? first.slot : chosen;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { loading, unloading, waste, ...rest } = readDraft(e.currentTarget);
    void run(
      { loadingSiteId: loading, unloadingSiteId: unloading, wasteType: waste, ...rest, date, slot },
      (id) => orderPath(role, id as number),
    );
  }

  return (
    <form className="grid grid-cols-1 items-start gap-5 @3xl:grid-cols-[1fr_18rem]" onSubmit={submit} onChange={(e) => setDraft(readDraft(e.currentTarget))}>
      <div className="min-w-0 space-y-4">
        <Group title="현장" icon={<PinIcon />}>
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
        </Group>
        <Group title="폐기물" icon={<TruckIcon />}>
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
        </Group>
        <Group title="일정" icon={<CalendarIcon />}>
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
        </Group>
        <Group title="대수와 운송료" icon={<CalculatorIcon />}>
          <Field label="필요 대수">
            <input className={FIELD} type="number" name="count" min={1} max={10} defaultValue={DEFAULT.count} required />
          </Field>
          <Field label="1대당 운송료(원)">
            <input className={FIELD} type="number" name="fare" min={1} max={10_000_000} defaultValue={DEFAULT.fare} required />
          </Field>
        </Group>
      </div>
      <aside className={`${CARD} space-y-4 @3xl:sticky @3xl:top-20`} aria-label="주문 요약">
        <h2 className="text-lg font-bold">주문 요약</h2>
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-x-1.5 leading-snug font-bold">
            {nameOf(loading, draft.loading)} <ArrowIcon className="size-4 text-brand" /> {nameOf(unloading, draft.unloading)}
          </p>
          <p className="text-ink-soft tabular-nums">
            {date || "날짜 미정"} {SLOTS[slot].label}
          </p>
        </div>
        <p className="flex flex-wrap gap-1.5">
          <Chip tone="bg-tonnage text-tonnage-ink">{draft.tonnage}톤</Chip>
          <Chip>{WASTE_TYPES[draft.waste]}</Chip>
        </p>
        <p className="border-t border-line pt-3 text-ink-soft tabular-nums">
          {won(draft.fare)} × {draft.count}대
          <span className="block text-2xl font-extrabold text-brand">{won(draft.fare * draft.count)}</span>
        </p>
        <button className={`${PRIMARY_BUTTON} @lg:!w-full`} disabled={busy}>
          주문 등록
        </button>
        {error && (
          <p className="text-sm text-alert-ink" role="alert">
            {error}
          </p>
        )}
      </aside>
    </form>
  );
}
