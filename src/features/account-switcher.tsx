"use client";

import { ROLE_LABELS, type Account } from "@/domain/accounts";
import { useLogin } from "./use-login";

/** 고른 계정으로 다시 로그인한다. 역할만 바꾸는 것이 아니므로 권한 검사는 그대로 작동한다. */
export function AccountSwitcher({ accounts, current }: { accounts: Account[]; current: string | null }) {
  const { login, failed } = useLogin();
  const roles = [...new Set(accounts.map((a) => a.role))];

  return (
    <div className="relative min-w-0 print:hidden">
      <select
        className="h-10 w-full max-w-36 min-w-0 truncate rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-ink"
        aria-label="계정"
        value={current ?? ""}
        onChange={(e) => {
          const account = accounts.find((a) => a.id === e.target.value);
          if (account) login(account);
        }}
      >
        {!current && <option value="">계정 고르기</option>}
        {roles.map((role) => (
          <optgroup key={role} label={ROLE_LABELS[role]}>
            {accounts
              .filter((a) => a.role === role)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      {failed && (
        <p className="absolute top-full right-0 z-30 mt-1 w-52 rounded-lg bg-ink p-3 text-sm text-white" role="alert">
          계정을 바꾸지 못했습니다. 다시 골라 주세요.
        </p>
      )}
    </div>
  );
}
