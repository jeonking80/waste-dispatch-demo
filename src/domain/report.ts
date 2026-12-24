import type { Status } from "./status";

/** 완료 보고 때 고르는 가상 위치 */
export type ReportLocation = "ARRIVED" | "AWAY" | "FAILED";
export type Evidence = "PHOTO" | "TICKET";

export const EVIDENCE_LABELS: Record<Evidence, string> = { PHOTO: "하차 사진", TICKET: "계량표" };

export const LOCATION_LABELS: Record<ReportLocation, string> = { ARRIVED: "하차지 도착", AWAY: "하차지에서 벗어남", FAILED: "위치 확인 실패" };

export const ALLOWED_DISTANCE_M = 300;

interface Point {
  x: number;
  y: number;
}

// 하차지에서 떨어진 거리: 150m, 1,500m
const OFFSETS = { ARRIVED: { x: 120, y: 90 }, AWAY: { x: 1200, y: 900 } };

export function virtualPosition(location: ReportLocation, site: Point): (Point & { distance: number }) | null {
  if (location === "FAILED") return null;
  const { x, y } = OFFSETS[location];
  return { x: site.x + x, y: site.y + y, distance: Math.round(Math.hypot(x, y)) };
}

/** 위치와 증빙이 모두 정상일 때만 배출자 확인으로 넘기고, 아니면 관리자가 검수한다. 보고 자체는 막지 않는다. */
export function judgeReport(distance: number | null, evidence: readonly Evidence[]): Extract<Status<"dispatch">, "REPORTED" | "NEEDS_REVIEW"> {
  const complete = evidence.includes("PHOTO") && evidence.includes("TICKET");
  return complete && distance !== null && distance <= ALLOWED_DISTANCE_M ? "REPORTED" : "NEEDS_REVIEW";
}
