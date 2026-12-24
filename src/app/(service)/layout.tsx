import { DriverShell } from "@/features/shell/driver-shell";
import { loadShell } from "@/features/shell/load-shell";
import { LoginShell } from "@/features/shell/login-shell";
import { ShipperShell } from "@/features/shell/shipper-shell";
import { countUnread } from "@/server/queries";
import { LiveRefresh } from "@/ui/live-refresh";

/** 서비스 앱. 기사에게는 모바일 앱, 배출자에게는 업무 포털로 보인다. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { account, switcher, db } = await loadShell("service");
  if (!account) {
    return (
      <LoginShell scope="service" switcher={switcher}>
        {children}
      </LoginShell>
    );
  }
  const shared = { switcher, unread: await countUnread(db, account.id) };
  return (
    <>
      <LiveRefresh scope="service" />
      {account.role === "driver" ? (
        <DriverShell {...shared}>{children}</DriverShell>
      ) : (
        <ShipperShell orgName={account.orgName} {...shared}>
          {children}
        </ShipperShell>
      )}
    </>
  );
}
