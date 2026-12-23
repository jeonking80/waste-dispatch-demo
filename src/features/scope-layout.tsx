import { connection } from "next/server";
import type { Scope } from "@/domain/accounts";
import { listAccounts } from "@/server/accounts";
import { isDemoMode } from "@/server/config";
import { currentAccount } from "@/server/session";
import { AccountSwitcher } from "./account-switcher";

export async function ScopeLayout({ scope, children }: { scope: Scope; children: React.ReactNode }) {
  await connection();
  return (
    <>
      {isDemoMode() && <AccountSwitcher accounts={await listAccounts()} current={(await currentAccount(scope))?.id ?? null} />}
      {children}
    </>
  );
}
