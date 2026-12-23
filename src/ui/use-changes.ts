"use client";

import { useEffect, useRef } from "react";
import { usePaneUrl } from "./pane";
import type { Scope } from "@/domain/accounts";

/**
 * 서버의 변경 알림을 받아 onChange를 부른다. 화면은 이때 최신 내용을 다시 조회한다.
 *
 * 브라우저는 한 주소에 연결을 6개까지만 연다(HTTP/1.1). 보이지 않는 탭이 연결을 차지하지 않도록
 * 숨겨지면 끊고, 다시 보이면 마지막으로 받은 번호부터 이어서 받는다.
 */
export function useChanges(scope: Scope, onChange: () => void): void {
  const url = usePaneUrl()(`/api/${scope}/events`);
  const callback = useRef(onChange);
  useEffect(() => {
    callback.current = onChange;
  });

  useEffect(() => {
    let source: EventSource | null = null;
    let lastId = "";

    const receive = (event: MessageEvent) => {
      lastId = event.lastEventId;
      callback.current();
    };
    const sync = () => {
      if (document.hidden) {
        source?.close();
        source = null;
      } else if (!source) {
        source = new EventSource(lastId ? `${url}?after=${lastId}` : url);
        for (const type of ["ready", "change", "reset"]) source.addEventListener(type, receive);
      }
    };

    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      source?.close();
    };
  }, [url]);
}
