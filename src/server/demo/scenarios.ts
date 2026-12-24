import { randomUUID } from "node:crypto";
import { addDays, kstDate } from "@/domain/schedule";
import type { ScenarioId } from "@/domain/scenarios";
import { seedSamples } from "../../../db/seed/samples";
import { now } from "../clock";
import { CommandError } from "../commands/error";
import { perform, type Context } from "../commands/perform";
import { resetDb } from "../db/reset";
import type { Db } from "../db/types";
import { emitter } from "../events/bus";
import { acceptAs, act } from "./act";

/** 배출자, 기사, 관리자 칸에서 열 화면 */
export type Paths = [string, string, string];

const newOrder = async (context: Context, count = 1) =>
  (await act(context, "shipper-a", "order.create", {
    loadingSiteId: "loading-01", unloadingSiteId: "unloading-01", wasteType: "CONCRETE", tonnage: 15, date: addDays(kstDate(now()), 1), slot: 1, fare: 250_000, count,
  })) as number;

async function startedRun(context: Context): Promise<{ order: number; run: number }> {
  const order = await newOrder(context);
  const run = await acceptAs(context, "driver-01", order);
  await act(context, "driver-01", "dispatch.start", { id: run });
  return { order, run };
}

const PREPARE: Record<ScenarioId, (context: Context) => Promise<Paths>> = {
  1: async () => ["/orders/new", "/", "/admin/settlements"],
  2: async (context) => {
    const order = await newOrder(context);
    return [`/orders/${order}`, "/", `/admin/orders/${order}`];
  },
  3: async (context) => {
    const { order } = await startedRun(context);
    return [`/orders/${order}`, `/orders/${order}`, "/admin/reviews"];
  },
  4: async (context) => {
    const { run } = await startedRun(context);
    await act(context, "driver-01", "dispatch.report", { id: run, location: "ARRIVED", evidence: ["PHOTO", "TICKET"] });
    await act(context, "shipper-a", "dispatch.confirm", { id: run });
    const settlement = await act(context, "admin-01", "dispatch.settle", { id: run });
    return [`/settlements/${settlement}`, `/settlements/${settlement}`, "/admin/settlements"];
  },
  5: async (context) => {
    const order = await newOrder(context, 3);
    return [`/orders/${order}`, "/", `/admin/orders/${order}`];
  },
};

/** 데이터를 처음 상태로 되돌리고 시나리오에 필요한 것을 만들어 둔다. 모두 한 번에 저장한다. */
export async function startScenario(db: Db, id: ScenarioId): Promise<Paths> {
  let paths: Paths | undefined;
  await resetDb(db, async (tx) => {
    await seedSamples(tx);
    paths = await PREPARE[id]({ tx, emit: emitter(tx) });
  });
  return paths!;
}

/** 이 주문의 제안을 받은 기사 모두가 동시에 수락한다. 확정된 수와 마감된 수를 돌려준다. */
export async function rush(db: Db, orderId: number): Promise<{ accepted: number; closed: number }> {
  const offers = await db.query<{ id: number; driver_id: string }>("SELECT id, driver_id FROM offers WHERE order_id = $1 AND status = 'PENDING' ORDER BY random()", [orderId]);
  const answers = await Promise.all(
    offers.map(({ id, driver_id }) =>
      perform(db, { userId: driver_id, key: randomUUID(), request: `rush ${id}` }, (context) => act(context, driver_id, "offer.accept", { id })).then(
        () => true,
        (error) => {
          if (error instanceof CommandError) return false;
          throw error;
        },
      ),
    ),
  );
  const accepted = answers.filter(Boolean).length;
  return { accepted, closed: answers.length - accepted };
}
