import type { Role } from "@/domain/actor";

export const orderPath = (role: Role, id: number) => (role === "admin" ? `/admin/orders/${id}` : `/orders/${id}`);
