import { AdminShell } from "@/features/shell/admin-shell";
import { loadShell } from "@/features/shell/load-shell";
import { LoginShell } from "@/features/shell/login-shell";
import { countPending } from "@/server/queries";
import { LiveRefresh } from "@/ui/live-refresh";

/** 관제 백오피스 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { account, switcher, db } = await loadShell("admin");
  if (!account) {
    return (
      <LoginShell scope="admin" switcher={switcher}>
        {children}
      </LoginShell>
    );
  }
  return (
    <>
      <LiveRefresh scope="admin" />
      <AdminShell name={account.name} switcher={switcher} pending={await countPending(db)}>
        {children}
      </AdminShell>
    </>
  );
}
