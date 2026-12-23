import type { Account } from "@/domain/accounts";
import { getDb } from "./db";

export const ACCOUNT_COLUMNS = `u.id, u.name, u.role, u.org_id AS "orgId", o.name AS "orgName", u.approval`;

/** 데모 계정 목록. 배출자, 기사, 관리자 순 */
export async function listAccounts(): Promise<Account[]> {
  return (await getDb()).query<Account>(
    `SELECT ${ACCOUNT_COLUMNS} FROM users u LEFT JOIN organizations o ON o.id = u.org_id
     ORDER BY array_position(ARRAY['shipper', 'driver', 'admin'], u.role), u.id`,
  );
}

export async function findAccount(id: unknown): Promise<Account | undefined> {
  return typeof id === "string" ? (await listAccounts()).find((a) => a.id === id) : undefined;
}
