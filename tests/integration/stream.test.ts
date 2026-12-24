import { afterAll, beforeAll, expect, test } from "vitest";
import { SYSTEM, type Actor } from "@/domain/actor";
import { seedIfEmpty } from "@/server/db/reset";
import { addDispatch, addOffer, addOrder, addSettlement, SLOT_08 } from "../support/fixtures";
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

const ADMIN: Actor = { role: "admin", id: "admin-01", orgId: null, approved: true };
const driver = (no: string): Actor => ({ role: "driver", id: `driver-${no}`, orgId: null, approved: true });
const shipper = (x: string): Actor => ({ role: "shipper", id: `shipper-${x}`, orgId: `shipper-${x}`, approved: true });

const change = (topic: string) => mutate(db, (_tx, emit) => emit({ entity: "test", entityId: topic, action: "test", actor: SYSTEM }));

function connect(init: { after?: string; lastEventId?: string } = {}, actor = ADMIN, isLoggedIn = async () => true) {
  const abort = new AbortController();
  const url = "http://localhost/api/service/events" + (init.after ? `?after=${init.after}` : "");
  const headers = init.lastEventId ? { "Last-Event-ID": init.lastEventId } : undefined;
  const reader = eventStream(new Request(url, { headers, signal: abort.signal }), db, actor, isLoggedIn).body!.getReader();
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

test("로그인이 끝나면 그 뒤의 변경을 보내지 않고 연결을 닫는다", async () => {
  const listeners = listenerCount();
  let loggedIn = true;
  const stream = connect({}, ADMIN, async () => loggedIn);
  expect((await stream.next()).event).toBe("ready");
  await change("before");
  expect((await stream.next()).topic).toBe("before");
  loggedIn = false;
  await change("after");
  await expect(stream.next()).rejects.toThrow("연결이 끝났습니다");
  expect(listenerCount()).toBe(listeners);
});

test("볼 수 있는 변경만 보낸다. 다시 연결해 놓친 변경을 받을 때도 같다", async () => {
  await seedIfEmpty(db);
  const order = await addOrder(db, { required_count: 2, remaining_count: 1 });
  const offer1 = await addOffer(db, order, "driver-01");
  const offer2 = await addOffer(db, order, "driver-02");
  const dispatch = await addDispatch(db, "03", SLOT_08, "SETTLED", order);
  const settlement = await addSettlement(db, dispatch, { payee_user_id: null, payee_org_id: "carrier-1" });
  const other = await addOrder(db, { shipper_org_id: "shipper-b", loading_site_id: "loading-03" });

  const [account] = await db.query<{ id: number }>("SELECT id FROM payout_accounts WHERE payee_user_id = 'driver-12'");
  const [orgAccount] = await db.query<{ id: number }>("SELECT id FROM payout_accounts WHERE payee_org_id = 'carrier-1'");

  const viewers: [Actor, string[]][] = [
    [ADMIN, [`order:${order}`, `offer:${offer1}`, `offer:${offer2}`, `dispatch:${dispatch}`, `settlement:${settlement}`, `order:${other}`, "member:driver-12", `account:${account!.id}`, `account:${orgAccount!.id}`, "vehicle:DEMO-12", "end"]],
    [shipper("a"), [`order:${order}`, `offer:${offer1}`, `offer:${offer2}`, `dispatch:${dispatch}`, `settlement:${settlement}`]],
    [shipper("b"), [`order:${other}`]],
    [shipper("c"), []],
    [driver("01"), [`order:${order}`, `offer:${offer1}`]],
    [driver("02"), [`order:${order}`, `offer:${offer2}`]],
    // 소속 업체가 받는 정산은 기사에게 알리지 않는다.
    [driver("03"), [`order:${order}`, `dispatch:${dispatch}`]],
    [driver("04"), []],
    // 주문에 딸리지 않은 변경은 관리자와 당사자에게만 보낸다.
    [driver("12"), ["member:driver-12", `account:${account!.id}`, "vehicle:DEMO-12"]],
  ];
  const live = viewers.map(([actor]) => connect({}, actor));
  const cursors = await Promise.all(live.map(async (s) => (await s.next()).cursor));

  const note = (entity: string, entityId: string | number, orderId?: number) =>
    mutate(db, (_tx, emit) => emit({ entity, entityId, orderId, action: "test", actor: SYSTEM }));
  await note("order", order, order);
  await note("offer", offer1, order);
  await note("offer", offer2, order);
  await note("dispatch", dispatch, order);
  await note("settlement", settlement, order);
  await note("order", other, other);
  await note("member", "driver-12");
  await note("account", account!.id);
  await note("account", orgAccount!.id); // 소속 업체의 계좌는 소속 기사에게도 보내지 않는다.
  await note("vehicle", "DEMO-12");
  await change("end");

  const missed = viewers.map(([actor], i) => connect({ after: cursors[i] }, actor));
  await Promise.all(missed.map(async (s) => expect((await s.next()).event).toBe("ready")));
  for (const streams of [live, missed]) {
    for (const [i, [actor, topics]] of viewers.entries()) {
      const got: (string | undefined)[] = [];
      while (got.length < topics.length) got.push((await streams[i]!.next()).topic);
      expect(got, actor.id!).toEqual(topics);
    }
  }
  // 다음에 온 것이 초기화 알림이면 그 사이에 더 보낸 것이 없다.
  await rebuild();
  broadcastReset();
  for (const s of [...live, ...missed]) {
    expect((await s.next()).event).toBe("reset");
    s.abort.abort();
  }
});
