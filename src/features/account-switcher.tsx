"use client";

import { ROLE_LABELS, type Account } from "@/domain/accounts";
import { useLogin } from "./use-login";

/** 고른 계정으로 다시 로그인한다. 역할만 바꾸는 것이 아니므로 권한 검사는 그대로 작동한다. */
export function AccountSwitcher({ accounts, current }: { accounts: Account[]; current: string | null }) {
  const { login, failed } = useLogin();
  const roles = [...new Set(accounts.map((a) => a.role))];

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-2 border-b border-stone-200 bg-white px-4 py-1.5 text-sm print:hidden">
      {failed && <p role="alert">계정을 바꾸지 못했습니다. 다시 골라 주세요.</p>}
      <label className="flex items-center gap-2">
        계정
        <select
          className="min-h-11 rounded-md border border-stone-300 bg-white px-2"
          value={current ?? ""}
          onChange={(e) => {
            const account = accounts.find((a) => a.id === e.target.value);
            if (account) login(account);
          }}
        >
          {!current && <option value="">선택 안 함</option>}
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
      </label>
    </div>
  );
}
