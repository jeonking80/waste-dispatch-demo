import type { Db } from "../db";
import { subscribe, type ChangeEvent } from "./bus";

const HEARTBEAT_MS = 15_000;

/** 화면이 마지막으로 받은 위치. "DB 값-변경 번호" 형식으로 주고받는다. */
interface Cursor {
  instance: string;
  id: number;
}

function readCursor(request: Request): Cursor | null {
  // 브라우저가 스스로 다시 연결하면 헤더로, 화면이 새로 연결하면 주소로 보낸다.
  const raw = request.headers.get("last-event-id") || new URL(request.url).searchParams.get("after");
  const match = raw?.match(/^([0-9a-f]{8})-(\d{1,15})$/);
  return match ? { instance: match[1]!, id: Number(match[2]) } : null;
}

/**
 * 변경 알림(SSE). 어느 건이 바뀌었는지만 보내고 내용은 보내지 않는다.
 *
 * - ready: 연결됨. 화면은 이때 최신 내용을 다시 조회한다.
 * - change: 변경 1건
 * - reset: 데이터가 초기화됨. 화면은 처음부터 다시 불러온다.
 */
export function eventStream(request: Request, db: Db): Response {
  const encoder = new TextEncoder();
  let stop = () => {};

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let instance = "";
      let sent = 0;
      // 배열이면 위치를 맞추는 중이다. 그동안 온 변경은 모아 두었다가 이어서 보낸다.
      let pending: ChangeEvent[] | null = [];

      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop(); // 이미 끊긴 연결
        }
      };
      const sendAt = (id: number, event: string, data: object) => {
        sent = id;
        send(`id: ${instance}-${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      const sendChange = (event: ChangeEvent) => {
        if (event.id > sent) sendAt(event.id, "change", { topic: event.topic });
      };

      const sync = async (cursor: Cursor | null, forceReset: boolean) => {
        if (closed) return;
        pending = [];
        try {
          const [row] = await db.query<{ instance: string; latest: number }>(
            "SELECT id AS instance, (SELECT coalesce(max(id), 0) FROM events) AS latest FROM db_instance",
          );
          instance = row!.instance;
          const latest = Number(row!.latest);
          if (forceReset || (cursor && cursor.instance !== instance)) {
            sendAt(latest, "reset", {});
          } else if (!cursor || cursor.id > latest) {
            sendAt(latest, "ready", {});
          } else {
            sendAt(cursor.id, "ready", {});
            const missed = await db.query<ChangeEvent>("SELECT id, topic FROM events WHERE id > $1 ORDER BY id", [cursor.id]);
            missed.forEach(sendChange);
          }
          const buffered = pending;
          pending = null;
          buffered.forEach(sendChange);
        } catch (error) {
          console.error("변경 알림 연결 실패", error);
          stop(); // 화면이 다시 연결한다.
        }
      };

      let queue = Promise.resolve();
      // 놓친 변경을 조회하는 동안 생긴 변경도 빠지지 않도록 먼저 구독한다.
      const unsubscribe = subscribe((signal) => {
        if (signal.type === "reset") {
          pending = []; // 위치를 다시 맞출 때까지 새 변경을 이전 위치로 보내지 않는다.
          queue = queue.then(() => sync(null, true));
        }
        else if (pending) pending.push(signal);
        else sendChange(signal);
      });
      const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      stop = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", stop);
        try {
          controller.close();
        } catch {
          // 이미 닫힌 연결
        }
      };
      request.signal.addEventListener("abort", stop);
      if (request.signal.aborted) return stop();

      send("retry: 1000\n");
      queue = queue.then(() => sync(readCursor(request), false));
      await queue;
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
