"use client";

import { useEffect, useRef, useTransition } from "react";
import type { Scope } from "@/domain/accounts";
import { usePaneRouter } from "./pane";
import { useChanges } from "./use-changes";

const REFRESH_LIMIT_MS = 10_000;

/** 볼 수 있는 건이 바뀌면 화면을 다시 조회한다. 입력하던 내용은 그대로 남는다. */
export function LiveRefresh({ scope }: { scope: Scope }) {
  const { refresh } = usePaneRouter();
  const [pending, start] = useTransition();
  const finish = useRef<() => void>(undefined);

  useEffect(() => {
    if (!pending) finish.current?.();
  }, [pending]);

  // 조회가 끝나야 다음 조회를 시작하도록 끝나는 때를 알려 준다. 끝을 놓쳐도 멈추지 않게 시간 제한을 둔다.
  useChanges(
    scope,
    () =>
      new Promise<void>((resolve) => {
        const limit = setTimeout(resolve, REFRESH_LIMIT_MS);
        finish.current = () => {
          clearTimeout(limit);
          resolve();
        };
        start(refresh);
      }),
  );
  return null;
}
