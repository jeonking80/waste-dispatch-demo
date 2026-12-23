import { afterAll, beforeAll, expect, test } from "vitest";
import { SYSTEM } from "@/domain/actor";
import { migrate } from "@/server/db/migrate";
import { openPglite } from "@/server/db/pglite";
import type { Db } from "@/server/db/types";
import { broadcastReset, listenerCount, mutate } from "@/server/events/bus";
import { eventStream } from "@/server/events/stream";

let db: Db;
beforeAll(async () => {
  db = await openPglite();
  await migrate(db);
});
afterAll(() => db.close());

const change = (topic: string) => mutate(db, (_tx, emit) => emit({ entity: "test", entityId: topic, action: "test", actor: SYSTEM }));

function connect(init: { after?: string; lastEventId?: string } = {}) {
  const abort = new AbortController();
  const url = "http://localhost/api/service/events" + (init.after ? `?after=${init.after}` : "");
  const headers = init.lastEventId ? { "Last-Event-ID": init.lastEventId } : undefined;
  const reader = eventStream(new Request(url, { headers, signal: abort.signal }), db).body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  /** 다음 알림 1건. 기다려도 오지 않으면 실패한다. */
  async function next(): Promise<{ cursor: string; id: number; event: string; topic?: string }> {
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const field = (name: string) => block.match(new RegExp(`^${name}: (.*)$`, "m"))?.[1];
        if (field("event")) return { cursor: field("id")!, id: Number(field("id")!.split("-")[1]), event: field("event")!, ...JSON.parse(field("data")!.replace("test:", "")) };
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
  for (const cursor of [{ lastEventId: seen.cursor }, { after: seen.cursor }]) {
    const again = connect(cursor);
    expect((await again.next()).event).toBe("ready");
    expect((await again.next()).topic).toBe("b");
    expect((await again.next()).topic).toBe("c");
    await change("d");
    expect((await again.next()).topic).toBe("d");
    again.abort.abort();
    // 다음 반복도 b, c, d만 보도록 맞춘다.
    await db.query("DELETE FROM events WHERE topic = 'test:d'");
  }
});

test("놓친 변경을 조회하는 동안 생긴 변경도 빠지거나 겹치지 않는다", async () => {
  const before = connect();
  const { cursor } = await before.next();
  before.abort.abort();
  const topics = Array.from({ length: 30 }, (_, i) => `race-${i}`);
  await Promise.all(topics.slice(0, 10).map(change));
  const writes = topics.slice(10).map(change);
  const stream = connect({ after: cursor });
  expect((await stream.next()).event).toBe("ready");
  const got: { id: number; topic?: string }[] = [];
  while (got.length < topics.length) got.push(await stream.next());
  await Promise.all(writes);
  expect(got.map((e) => e.topic).sort()).toEqual([...topics].sort());
  expect(got.map((e) => e.id)).toEqual(got.map((e) => e.id).sort((a, b) => a - b));
  stream.abort.abort();
});

async function rebuild() {
  await db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await migrate(db);
}

test("초기화하면 열린 화면에 알리고, 번호가 1부터 다시 시작해도 이어서 보낸다", async () => {
  const stream = connect();
  expect((await stream.next()).id).toBeGreaterThan(1);
  await rebuild();
  broadcastReset();
  const same = change("same-moment"); // 초기화 직후의 변경은 새 위치로만 나간다.
  const reset = await stream.next();
  expect(reset.event).toBe("reset");
  await same;
  if (reset.id === 0) expect(await stream.next()).toMatchObject({ id: 1, topic: "same-moment" });
  await change("fresh");
  expect(await stream.next()).toMatchObject({ event: "change", id: 2, topic: "fresh" });
  stream.abort.abort();
});

test("끊긴 사이에 초기화되고 번호가 다시 앞질러도 초기화를 알아챈다", async () => {
  await change("a");
  const first = connect();
  const { cursor, id } = await first.next();
  first.abort.abort();
  await rebuild();
  for (let i = 0; i <= id; i++) await change("fresh");
  const again = connect({ after: cursor });
  expect((await again.next()).event).toBe("reset");
  again.abort.abort();
});

test("알아볼 수 없는 위치를 보내면 새 연결로 다룬다", async () => {
  const stream = connect({ after: "999999" });
  expect((await stream.next()).event).toBe("ready");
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
