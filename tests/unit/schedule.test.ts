import { afterEach, expect, test } from "vitest";
import { adjacentZones } from "@/domain/catalog";
import { SLOT_IDS, addDays, hasStarted, kstDate, nextOpenSlot, slotTimes } from "@/domain/schedule";
import { now, setClock } from "@/server/clock";

afterEach(() => setClock(null));

test("한국 날짜와 시간대로 계산한다", () => {
  expect(kstDate(new Date("2026-12-23T14:59:59Z"))).toBe("2026-12-23");
  expect(kstDate(new Date("2026-12-23T15:00:00Z"))).toBe("2026-12-24");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(slotTimes("2026-12-24", 1)).toEqual({ startsAt: new Date("2026-12-23T23:00:00Z"), endsAt: new Date("2026-12-24T01:00:00Z") });
});

test.each([
  ["2026-12-24T07:59:59+09:00", { date: "2026-12-24", slot: 1 }],
  ["2026-12-24T08:00:00+09:00", { date: "2026-12-24", slot: 2 }],
  ["2026-12-24T14:59:59+09:00", { date: "2026-12-24", slot: 4 }],
  ["2026-12-24T15:00:00+09:00", { date: "2026-12-25", slot: 1 }],
])("%s에 고를 가장 가까운 시간대", (at, expected) => expect(nextOpenSlot(new Date(at))).toEqual(expected));

test("주문 화면에서 막는 시간대는 실제로 시작한 시간대와 같다", () => {
  for (let hour = 0; hour < 24; hour++) {
    const at = new Date(Date.parse("2026-12-24T00:00:00+09:00") + hour * 3_600_000);
    const first = nextOpenSlot(at);
    for (const date of [first.date, addDays(first.date, 1)])
      for (const slot of SLOT_IDS) expect(hasStarted(date, slot, first), `${hour}시, ${date}, ${slot}`).toBe(slotTimes(date, slot).startsAt <= at);
  }
});

test("이웃한 권역만 인접으로 본다", () => {
  expect([1, 2, 3, 4].map((z) => adjacentZones(z as 1 | 2 | 3 | 4))).toEqual([[2], [1, 3], [2, 4], [3]]);
});

test("시험에서 현재 시각을 바꿀 수 있다", () => {
  const at = new Date("2026-01-02T03:04:05Z");
  setClock(at);
  now().setFullYear(2000); // 받은 값을 고쳐도 시계는 그대로다.
  expect(now()).toEqual(at);
  setClock(null);
  expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(1000);
});
