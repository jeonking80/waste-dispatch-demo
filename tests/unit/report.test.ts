import { expect, test } from "vitest";
import { formatSlot, won } from "@/domain/format";
import { judgeReport, virtualPosition, type Evidence } from "@/domain/report";

const BOTH: Evidence[] = ["PHOTO", "TICKET"];

test("위치와 증빙이 모두 정상일 때만 확인 대기로 넘긴다", () => {
  expect(judgeReport(0, BOTH)).toBe("REPORTED");
  expect(judgeReport(300, BOTH)).toBe("REPORTED");
  expect(judgeReport(301, BOTH)).toBe("NEEDS_REVIEW");
  expect(judgeReport(null, BOTH)).toBe("NEEDS_REVIEW");
  for (const evidence of [[], ["PHOTO"], ["TICKET"]] as Evidence[][]) expect(judgeReport(0, evidence)).toBe("NEEDS_REVIEW");
});

test("가상 위치는 이름과 거리가 맞는다", () => {
  const site = { x: 1000, y: 2000 };
  expect(virtualPosition("ARRIVED", site)).toEqual({ x: 1120, y: 2090, distance: 150 });
  expect(virtualPosition("AWAY", site)!.distance).toBeGreaterThan(300);
  expect(virtualPosition("FAILED", site)).toBeNull();
});

test("한국 시간으로 날짜와 금액을 보여 준다", () => {
  const at = new Date("2026-12-24T23:00:00Z"); // 한국 25일 8시
  expect(formatSlot(at, 1, new Date("2026-12-24T14:59:00Z"))).toBe("12월 25일 (금) 08–10시");
  expect(formatSlot(at, 1, new Date("2026-12-24T15:00:00Z"))).toBe("오늘 08–10시");
  expect(won(250000)).toBe("250,000원");
});
