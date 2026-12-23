import type { Actor, Role } from "./actor";

export type Scope = "service" | "admin";

export interface Account {
  id: string;
  name: string;
  role: Role;
  orgId: string | null;
  orgName: string | null;
  approval: "PENDING" | "APPROVED" | "REJECTED";
}

export const ROLE_LABELS: Record<Role, string> = { shipper: "배출자", driver: "기사", admin: "관리자" };

export const HOME: Record<Scope, string> = { service: "/", admin: "/admin" };
export const LOGIN: Record<Scope, string> = { service: "/login", admin: "/admin/login" };

export const scopeOf = (role: Role): Scope => (role === "admin" ? "admin" : "service");

export const actorOf = ({ id, role, orgId, approval }: Account): Actor => ({ id, role, orgId, approved: approval === "APPROVED" });
