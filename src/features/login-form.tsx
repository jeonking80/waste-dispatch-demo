"use client";

import { ROLE_LABELS, type Account } from "@/domain/accounts";
import { useLogin } from "./use-login";

function describe({ role, orgName, approval }: Account): string | null {
  if (role !== "driver") return null;
  return [orgName ? `${orgName} 소속` : "개인", approval === "PENDING" && "승인 대기"].filter(Boolean).join(" · ");
}

export function LoginForm({ accounts }: { accounts: Account[] }) {
  const { login, failed } = useLogin();
  const roles = [...new Set(accounts.map((a) => a.role))];

  return (
    <div className="space-y-6">
      {failed && <p role="alert">로그인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.</p>}
      {roles.map((role) => (
        <section key={role} className="space-y-2">
          <h2 className="font-semibold">{ROLE_LABELS[role]}</h2>
          {accounts
            .filter((a) => a.role === role)
            .map((account) => (
              <button
                key={account.id}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md border border-stone-300 bg-white px-4 text-left hover:border-emerald-800"
                onClick={() => login(account)}
              >
                <span>{account.name}</span>
                <span className="text-sm text-stone-600">{describe(account)}</span>
              </button>
            ))}
        </section>
      ))}
    </div>
  );
}
