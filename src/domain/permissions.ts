import type { Grants } from "./actor";

/** 상태를 바꾸지 않거나 상태 전이표 밖에 있는 권한. 설계안 2-1. 나머지 권한은 transitions.ts의 by에 있다. */
export const PERMISSIONS = {
  "order.view": { shipper: "own", driver: "own", admin: "any" },
  "order.reassign": { admin: "any" },
  "vehicle.break": { driver: "own" },
  "account.request": { driver: "payee" },
  "account.review": { admin: "any" },
  "account.changeForOrg": { admin: "orgPayee" },
  "member.review": { admin: "any" },
  "events.view": { shipper: "own", driver: "own", admin: "any" },
} satisfies Record<string, Grants>;
