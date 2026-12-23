"use client";

import { useState } from "react";
import { DEMO_ACCOUNTS, type Scope } from "@/domain/accounts";
import { usePaneUrl } from "@/ui/pane";

export function LoginForm({ scope }: { scope: Scope }) {
  const url = usePaneUrl();
  const [failed, setFailed] = useState(false);

  async function choose(accountId: string) {
    const response = await fetch(url("/api/demo/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId }),
    });
    if (response.ok) window.location.assign(url(scope === "admin" ? "/admin" : "/"));
    else setFailed(true);
  }

  return (
    <div className="space-y-3">
      {DEMO_ACCOUNTS.filter((a) => a.scope === scope).map((account) => (
        <button
          key={account.id}
          className="block min-h-11 w-full rounded-md border border-stone-300 bg-white px-4 text-left hover:border-emerald-800"
          onClick={() => choose(account.id)}
        >
          {account.name}
        </button>
      ))}
      {failed && <p role="alert">로그인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.</p>}
    </div>
  );
}
