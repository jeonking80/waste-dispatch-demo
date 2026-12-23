"use client";

import { useState } from "react";
import type { DemoAccount, Scope } from "@/domain/accounts";
import { usePaneUrl } from "@/ui/pane";
import { useChanges } from "@/ui/use-changes";

// M0 확인용 화면. M2에서 실제 업무 화면으로 바꾼다.
export function FoundationPanel({ scope, account }: { scope: Scope; account: DemoAccount }) {
  const url = usePaneUrl();
  const [total, setTotal] = useState<number | null>(null);

  useChanges(scope, async () => {
    const response = await fetch(url("/api/demo/stats"), { cache: "no-store" });
    if (response.ok) setTotal((await response.json()).events);
  });

  return (
    <section className="space-y-4">
      <p>
        로그인 계정: <strong data-testid="account">{account.name}</strong>
      </p>
      <p>
        저장된 변경: <strong data-testid="total">{total ?? "연결 중"}</strong>
      </p>
      <button
        className="min-h-11 rounded-md bg-emerald-800 px-4 font-medium text-white hover:bg-emerald-900"
        onClick={() => fetch(url("/api/demo/ping"), { method: "POST" })}
      >
        변경 보내기
      </button>
    </section>
  );
}
