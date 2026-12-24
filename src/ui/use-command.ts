"use client";

import { useRef, useState } from "react";
import { scopeOf } from "@/domain/accounts";
import type { Role } from "@/domain/actor";
import type { CommandName } from "@/domain/activity";
import { usePaneRouter, usePaneUrl } from "./pane";

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * 업무 명령을 보낸다. 답을 받지 못하면 같은 번호로 다시 보내므로, 서버에서 이미 처리됐더라도 두 번 처리되지 않는다.
 */
export function useCommand(role: Role, action: CommandName) {
  const url = usePaneUrl();
  const { push, refresh } = usePaneRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unanswered = useRef<{ body: string; key: string } | null>(null);

  async function run(input: object, next?: (result: unknown) => string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const body = JSON.stringify(input);
    if (unanswered.current?.body !== body) unanswered.current = { body, key: newKey() };
    const response = await fetch(url(`/api/${scopeOf(role)}/commands/${action}`), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": unanswered.current.key },
      body,
    }).catch(() => null);
    const answer = (await response?.json().catch(() => null)) as { result?: unknown; error?: string } | null;
    setBusy(false);

    if (!response || response.status >= 500) return setError("서버의 답을 받지 못했습니다. 다시 눌러 주세요.");
    unanswered.current = null;
    if (!response.ok) setError(answer?.error ?? "처리하지 못했습니다.");
    if (response.ok && next) push(next(answer?.result));
    else refresh(); // 거부됐을 때도 최신 상태를 보여 준다.
  }
  return { run, busy, error };
}
