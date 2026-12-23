import type { Db } from "../db";
import { subscribe, type ChangeEvent } from "./bus";

const HEARTBEAT_MS = 15_000;

function readCursor(request: Request): number | null {
  // 브라우저가 스스로 다시 연결하면 헤더로, 화면이 새로 연결하면 주소로 보낸다.
  const raw = request.headers.get("last-event-id") ?? new URL(request.url).searchParams.get("after");
  return raw !== null && /^\d{1,15}$/.test(raw) ? Number(raw) : null;
}

/**
 * 변경 알림(SSE). 어느 건이 바뀌었는지만 보내고 내용은 보내지 않는다.
 *
 * - ready: 연결됨. 화면은 이때 최신 내용을 다시 조회한다.
 * - change: 변경 1건
 * - reset: 화면이 아는 번호가 DB보다 앞선다. 데이터가 초기화된 것이므로 새로 불러온다.
 */
export function eventStream(request: Request, db: Db): Response {
  const encoder = new TextEncoder();
  let stop = () => {};

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let sent = 0;
      let pending: ChangeEvent[] | null = [];

      const send = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const sendChange = (event: ChangeEvent) => {
        if (event.id <= sent) return;
        sent = event.id;
        send(`id: ${event.id}\nevent: change\ndata: ${JSON.stringify({ topic: event.topic })}\n\n`);
      };

      // 놓친 변경을 조회하는 동안 생긴 변경도 빠지지 않도록 먼저 구독한다.
      const unsubscribe = subscribe((event) => (pending ? pending.push(event) : sendChange(event)));
      const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      stop = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // 이미 닫힌 연결
        }
      };
      request.signal.addEventListener("abort", stop, { once: true });
      if (request.signal.aborted) return stop();

      try {
        const [row] = await db.query<{ latest: number }>("SELECT coalesce(max(id), 0) AS latest FROM events");
        const latest = Number(row!.latest);
        const cursor = readCursor(request);
        send("retry: 1000\n");
        if (cursor === null || cursor > latest) {
          sent = latest;
          send(`id: ${latest}\nevent: ${cursor === null ? "ready" : "reset"}\ndata: {}\n\n`);
        } else {
          sent = cursor;
          send(`id: ${cursor}\nevent: ready\ndata: {}\n\n`);
          const missed = await db.query<ChangeEvent>("SELECT id, topic FROM events WHERE id > $1 ORDER BY id", [cursor]);
          missed.forEach(sendChange);
        }
        const buffered = pending;
        pending = null;
        buffered.forEach(sendChange);
      } catch (error) {
        console.error("변경 알림 연결 실패", error);
        stop();
      }
    },
    cancel() {
      stop();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
