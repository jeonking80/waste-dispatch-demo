import { SLOTS, kstDate, type Slot } from "./schedule";

const DATE = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" });
const DATE_TIME = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" });

export const won = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;

export const formatTime = (at: Date) => DATE_TIME.format(at);

/** 예: 오늘 08–10시, 12월 25일 (금) 10–12시 */
export function formatSlot(startsAt: Date, slot: Slot, now: Date): string {
  const day = kstDate(startsAt) === kstDate(now) ? "오늘" : DATE.format(startsAt);
  return `${day} ${SLOTS[slot].label}`;
}
