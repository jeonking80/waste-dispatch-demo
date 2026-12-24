"use client";

import { useEffect, useRef } from "react";
import { LOGIN, type Scope } from "@/domain/accounts";
import { coalesce } from "@/lib/coalesce";
import { usePaneUrl } from "./pane";

const RETRY_MS = 3000;

/** 시연 보드의 칸이 변경을 받았을 때 보드에 보내는 신호 */
export const CHANGED_MESSAGE = "wdd:changed";

/**
 * 서버의 변경 알림을 받아 refresh를 부른다. 화면은 이때 최신 내용을 다시 조회한다.
 *
 * 브라우저는 한 주소에 연결을 6개까지만 연다(HTTP/1.1). 보이지 않는 탭이 연결을 차지하지 않도록
 * 숨겨지면 끊고, 다시 보이면 마지막으로 받은 위치부터 이어서 받는다.
 */
export function useChanges(scope: Scope, refresh: () => unknown): void {
  const url = usePaneUrl();
  const eventsUrl = url(`/api/${scope}/events`);
  const meUrl = url(`/api/${scope}/me`);
  const loginUrl = url(LOGIN[scope]);
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });

  useEffect(() => {
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let cursor = "";
    const run = coalesce(() => (stopped ? undefined : latest.current()));

    const receive = (event: MessageEvent) => {
      cursor = event.lastEventId;
      if (event.type !== "ready" && window.parent !== window) window.parent.postMessage(CHANGED_MESSAGE, window.location.origin);
      void run();
    };
    const disconnect = () => {
      clearTimeout(retry);
      source?.close();
      source = null;
    };
    const connect = () => {
      if (source || stopped || document.hidden) return;
      const opened = new EventSource(cursor ? `${eventsUrl}?after=${cursor}` : eventsUrl);
      source = opened;
      for (const type of ["ready", "change", "reset"]) opened.addEventListener(type, receive);
      // 잠깐 끊기면 브라우저가 다시 연결한다. 서버가 거부하면 포기하므로 직접 처리한다.
      opened.onerror = () => {
        if (opened.readyState !== EventSource.CLOSED || source !== opened) return;
        source = null;
        void recover();
      };
    };
    const recover = async () => {
      const status = await fetch(meUrl).then((r) => r.status, () => 0);
      if (stopped) return;
      if (status === 401) window.location.assign(loginUrl);
      else retry = setTimeout(connect, RETRY_MS);
    };
    const onVisibility = () => (document.hidden ? disconnect() : connect());

    connect();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      disconnect();
    };
  }, [eventsUrl, meUrl, loginUrl]);
}
