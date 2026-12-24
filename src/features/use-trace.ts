"use client";

import { useEffect, useRef, useState } from "react";
import type { TraceEntry } from "@/server/demo/trace";

const POLL_MS = 500;
const URL = "/api/demo/trace";

/**
 * 서버의 기술 동작 기록을 읽는다. 브라우저가 한 주소에 여는 연결은 6개까지라서(HTTP/1.1)
 * 연결을 계속 차지하는 SSE 대신 짧게 다시 읽는다. onNew에는 새로 생긴 것만 준다.
 */
export function useTrace(onNew: (entries: TraceEntry[]) => void) {
  const [entries, setEntries] = useState<TraceEntry[]>([]);
  const latest = useRef(onNew);
  useEffect(() => {
    latest.current = onNew;
  });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seen: number | null = null;
    let shown = "";

    const read = async () => {
      if (document.hidden) return;
      const response = await fetch(URL);
      if (!response.ok || stopped) return;
      const { entries: next } = (await response.json()) as { entries: TraceEntry[] };
      const newest = next.at(-1)?.id ?? 0;
      if (seen !== null && newest > 0 && newest < seen) seen = 0; // 서버를 다시 켜면 번호가 처음부터 시작한다.
      const fresh = seen === null ? [] : next.filter((entry) => entry.id > seen!);
      seen = Math.max(seen ?? 0, newest);
      const key = `${next[0]?.id}-${newest}`;
      if (key !== shown) {
        shown = key;
        setEntries(next);
      }
      if (fresh.length) latest.current(fresh);
    };
    const poll = async () => {
      await read().catch(() => {}); // 서버가 잠깐 꺼져 있으면 다음에 다시 읽는다.
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const clear = async () => {
    if ((await fetch(URL, { method: "DELETE" })).ok) setEntries([]);
  };
  return { entries, clear };
}
