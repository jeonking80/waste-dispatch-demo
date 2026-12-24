/** 운행 시간대. 하루 4개, 한국 시간 기준 */
export const SLOTS = {
  1: { label: "08–10시", start: "08", end: "10" },
  2: { label: "10–12시", start: "10", end: "12" },
  3: { label: "13–15시", start: "13", end: "15" },
  4: { label: "15–17시", start: "15", end: "17" },
} as const;

export type Slot = keyof typeof SLOTS;
export const SLOT_IDS = [1, 2, 3, 4] as const satisfies readonly Slot[];

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;

/** 한국 날짜(YYYY-MM-DD) */
export const kstDate = (at: Date) => new Date(at.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export function slotTimes(date: string, slot: Slot): { startsAt: Date; endsAt: Date } {
  const { start, end } = SLOTS[slot];
  return { startsAt: new Date(`${date}T${start}:00:00+09:00`), endsAt: new Date(`${date}T${end}:00:00+09:00`) };
}

interface OpenSlot {
  date: string;
  slot: Slot;
}

/** 가장 가까운 시간대(first)와 같은 날이면 그보다 앞선 시간대는 이미 시작했다. */
export const hasStarted = (date: string, slot: Slot, first: OpenSlot) => date === first.date && slot < first.slot;

/** 아직 시작하지 않은 가장 가까운 시간대 */
export function nextOpenSlot(now: Date): OpenSlot {
  const today = kstDate(now);
  const slot = SLOT_IDS.find((id) => slotTimes(today, id).startsAt > now);
  return slot ? { date: today, slot } : { date: addDays(today, 1), slot: 1 };
}
