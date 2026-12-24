import { connection } from "next/server";
import { scopeOf, type Scope } from "@/domain/accounts";
import { listAccounts } from "@/server/accounts";
import { isDemoMode } from "@/server/config";
import { leaveLogin } from "@/server/session";
import { PaneLink } from "@/ui/pane";
import { LoginForm } from "./login-form";

export async function LoginPage({ scope, title, home }: { scope: Scope; title: string; home: string }) {
  await connection(); // 시연 모드는 실행할 때 정해진다.
  await leaveLogin(scope);
  const accounts = isDemoMode() ? (await listAccounts()).filter((a) => scopeOf(a.role) === scope) : null;
  return (
    <main className="mx-auto max-w-md space-y-6 p-4">
      <h1 className="text-xl font-bold">{title}</h1>
      {accounts ? <LoginForm accounts={accounts} /> : <p>시연 모드가 꺼져 있어 데모 계정을 쓸 수 없습니다.</p>}
      <PaneLink className="inline-block py-2 underline" href={home}>
        처음으로
      </PaneLink>
    </main>
  );
}
