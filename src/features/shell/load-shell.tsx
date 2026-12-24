import { connection } from "next/server";
import type { Scope } from "@/domain/accounts";
import { listAccounts } from "@/server/accounts";
import { isDemoMode } from "@/server/config";
import { getDb } from "@/server/db";
import { currentAccount } from "@/server/session";
import { AccountSwitcher } from "../account-switcher";

/** 어느 셸이든 쓰는 것: 로그인한 계정과 계정 바꾸기 */
export async function loadShell(scope: Scope) {
  await connection();
  const account = await currentAccount(scope);
  const switcher = isDemoMode() ? <AccountSwitcher accounts={await listAccounts()} current={account?.id ?? null} /> : null;
  return { account, switcher, db: await getDb() };
}
