"use client";

import { useState } from "react";
import { HOME, scopeOf, type Account } from "@/domain/accounts";
import { usePaneUrl } from "@/ui/pane";

/** 데모 계정으로 로그인하고 그 역할의 첫 화면으로 간다. */
export function useLogin() {
  const url = usePaneUrl();
  const [failed, setFailed] = useState(false);

  async function login({ id, role }: Account) {
    const response = await fetch(url("/api/demo/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: id }),
    }).catch(() => null);
    if (response?.ok) window.location.assign(url(HOME[scopeOf(role)]));
    else setFailed(true);
  }
  return { login, failed };
}
