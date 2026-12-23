import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "@/server/db/migrate";
import { openPglite } from "@/server/db/pglite";
import type { Db } from "@/server/db/types";
import { listenerCount, mutate } from "@/server/events/bus";
import { eventStream } from "@/server/events/stream";

let db: Db;
beforeAll(async () => {
  db = await openPglite();
  await migrate(db);
});
afterAll(() => db.close());

const change = (topic: string) => mutate(db, (_tx, emit) => emit(topic));

function connect(init: { after?: string; lastEventId?: string } = {}) {
  const abort = new AbortController();
  const url = "http://localhost/api/service/events" + (init.after ? `?after=${init.after}` : "");
  const headers = init.lastEventId ? { "Last-Event-ID": init.lastEventId } : undefined;
  const reader = eventStream(new Request(url, { headers, signal: abort.signal }), db).body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  /** 다음 알림 1건. 기다려도 오지 않으면 실패한다. */
  async function next(): Promise<{ id: number; event: string; topic?: string }> {
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const field = (name: string) => block.match(new RegExp(`^${name}: (.*)$`, "m"))?.[1];
        if (field("event")) return { id: Number(field("id")), event: field("event")!, ...JSON.parse(field("data")!) };
        continue;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error("연결이 끝났습니다");
      buffer += decoder.decode(value);
    }
  }
  return { next, abort, reader };
}

test("연결이 끊긴 사이의 변경을 순서대로 한 번씩 받는다", async () => {
  const first = connect();
  expect((await first.next()).event).toBe("ready");
  await change("a");
  const seen = await first.next();
  expect(seen).toMatchObject({ event: "change", topic: "a" });
  first.abort.abort();

  await change("b");
  await change("c");
  for (const cursor of [{ lastEventId: String(seen.id) }, { after: String(seen.id) }]) {
    const again = connect(cursor);
    expect((await again.next()).event).toBe("ready");
    expect((await again.next()).topic).toBe("b");
    expect((await again.next()).topic).toBe("c");
    await change("d");
    expect((await again.next()).topic).toBe("d");
    again.abort.abort();
    // 다음 반복도 b, c, d만 보도록 맞춘다.
    await db.query("DELETE FROM events WHERE topic = 'd'");
  }
});

test("놓친 변경을 조회하는 동안 생긴 변경도 빠지거나 겹치지 않는다", async () => {
  const [row] = await db.query<{ n: number }>("SELECT max(id) AS n FROM events");
  const topics = Array.from({ length: 30 }, (_, i) => `race-${i}`);
  await Promise.all(topics.slice(0, 10).map(change));
  const writes = topics.slice(10).map(change);
  const stream = connect({ after: String(row!.n) });
  expect((await stream.next()).event).toBe("ready");
  const got: { id: number; topic?: string }[] = [];
  while (got.length < topics.length) got.push(await stream.next());
  await Promise.all(writes);
  expect(got.map((e) => e.topic).sort()).toEqual([...topics].sort());
  expect(got.map((e) => e.id)).toEqual(got.map((e) => e.id).sort((a, b) => a - b));
  stream.abort.abort();
});

test("데이터가 초기화돼 번호가 앞서 있으면 다시 불러오라고 알린다", async () => {
  const stream = connect({ after: "999999" });
  expect((await stream.next()).event).toBe("reset");
  stream.abort.abort();
});

test("연결이 끝나면 수신 등록을 해제한다", async () => {
  const before = listenerCount();
  const aborted = connect();
  const cancelled = connect();
  await Promise.all([aborted.next(), cancelled.next()]);
  expect(listenerCount()).toBe(before + 2);
  aborted.abort.abort();
  await cancelled.reader.cancel();
  expect(listenerCount()).toBe(before);
});
