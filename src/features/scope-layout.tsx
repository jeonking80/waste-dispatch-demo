import { connection } from "next/server";
import type { Scope } from "@/domain/accounts";
import { listAccounts } from "@/server/accounts";
import { isDemoMode } from "@/server/config";
import { currentAccount } from "@/server/session";
import { LiveRefresh } from "@/ui/live-refresh";
import { AccountSwitcher } from "./account-switcher";
import { ServiceNav } from "./service-nav";

export async function ScopeLayout({ scope, children }: { scope: Scope; children: React.ReactNode }) {
  await connection();
  const account = await currentAccount(scope);
  return (
    <>
      {isDemoMode() && <AccountSwitcher accounts={await listAccounts()} current={account?.id ?? null} />}
      {account && (
        <>
          <ServiceNav role={account.role} />
          <LiveRefresh scope={scope} />
        </>
      )}
      {children}
    </>
  );
}
