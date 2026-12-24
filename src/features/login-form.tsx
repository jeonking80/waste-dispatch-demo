"use client";

import { ROLE_LABELS, type Account } from "@/domain/accounts";
import { BuildingIcon, NextIcon, ShieldIcon, TruckIcon } from "@/ui/icons";
import { useLogin } from "./use-login";

const ICONS = { shipper: BuildingIcon, driver: TruckIcon, admin: ShieldIcon };

function describe({ role, orgName, approval }: Account): string | null {
  if (role !== "driver") return null;
  return [orgName ? `${orgName} 소속` : "개인", approval === "PENDING" && "승인 대기"].filter(Boolean).join(" · ");
}

export function LoginForm({ accounts }: { accounts: Account[] }) {
  const { login, failed } = useLogin();
  const roles = [...new Set(accounts.map((a) => a.role))];

  return (
    <div className="space-y-6">
      {failed && (
        <p className="rounded-xl bg-alert-soft p-3 font-medium text-alert-ink" role="alert">
          로그인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.
        </p>
      )}
      {roles.map((role) => {
        const Icon = ICONS[role];
        return (
          <section key={role} className="space-y-2">
            <h2 className="flex items-center gap-2 font-bold">
              <Icon className="size-5 text-brand" />
              {ROLE_LABELS[role]}
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {accounts
                .filter((a) => a.role === role)
                .map((account) => (
                  <li key={account.id}>
                    <button className="flex min-h-13 w-full items-center gap-3 bg-white px-4 text-left hover:bg-blue-50" onClick={() => login(account)}>
                      <span className="font-semibold">{account.name}</span> <span className="ml-auto text-sm text-ink-soft">{describe(account)}</span>
                      <NextIcon className="size-4 text-slate-400" />
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
