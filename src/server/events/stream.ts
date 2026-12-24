import type { Actor } from "@/domain/actor";
import { coalesce } from "@/lib/coalesce";
import type { Db } from "../db";
import { visibleChanges } from "../visibility";
import { subscribe } from "./bus";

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
 * 변경 알림(SSE). 볼 수 있는 변경의 "대상:번호"만 보내고 내용은 보내지 않는다.
 *
 * - ready: 연결됨. 화면은 이때 최신 내용을 다시 조회한다.
 * - change: 변경 1건
 * - reset: 데이터가 초기화됨. 화면은 처음부터 다시 불러온다.
 *
 * 변경이 생겼다는 신호를 받으면 마지막 위치 뒤의 변경을 DB에서 읽어 보낸다. 새로 생긴 변경과
 * 끊긴 사이에 놓친 변경이 같은 길을 지나므로, 권한 검사도 순서도 한 곳에서만 정해진다.
 * 로그인이 끝났거나 다른 계정으로 바뀌었으면 연결을 닫는다. 화면은 지금 로그인으로 다시 연결한다.
 * 번호가 작은 변경이 먼저 저장된다는 전제가 있다. 연결이 하나인 PGlite에서는 늘 그렇다.
 */
export function eventStream(request: Request, db: Db, actor: Actor, isLoggedIn: () => Promise<boolean>): Response {
  const encoder = new TextEncoder();
  const { sql, key } = visibleChanges(actor);
  let stop = () => {};

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let ready = false;
      let cursor = readCursor(request);

      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop(); // 이미 끊긴 연결
        }
      };
      const sendAt = (at: Cursor, event: string, data: object) => {
        cursor = at;
        send(`id: ${at.instance}-${at.id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const pump = async () => {
        if (closed) return;
        try {
          if (!(await isLoggedIn())) return stop();
          // 초기화와 겹쳐도 섞이지 않도록 한 문장으로 읽는다.
          const rows = await db.query<{ instance: string; latest: number; id: number | null; topic: string }>(
            `SELECT i.id AS instance, (SELECT coalesce(max(id), 0) FROM events) AS latest, e.id, e.topic
             FROM db_instance i LEFT JOIN events e ON e.id > $2 AND ${sql} ORDER BY e.id`,
            [key, cursor?.id ?? Number.MAX_SAFE_INTEGER],
          );
          const { instance, latest } = rows[0]!;
          if (cursor && cursor.instance !== instance) {
            sendAt({ instance, id: latest }, "reset", {});
          } else {
            if (!ready) sendAt({ instance, id: cursor && cursor.id <= latest ? cursor.id : latest }, "ready", {});
            for (const { id, topic } of rows) if (id !== null) sendAt({ instance, id }, "change", { topic });
          }
          ready = true;
        } catch (error) {
          console.error("변경 알림 연결 실패", error);
          stop(); // 화면이 다시 연결한다.
        }
      };

      const next = coalesce(pump);
      const unsubscribe = subscribe(() => void next());
      const heartbeat = setInterval(() => {
        send(": ping\n\n");
        void next(); // 변경이 없어도 로그인이 살아 있는지 확인한다.
      }, HEARTBEAT_MS);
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
      await next();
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
