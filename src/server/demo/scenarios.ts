import { randomUUID } from "node:crypto";
import { addDays, kstDate } from "@/domain/schedule";
import type { ScenarioId } from "@/domain/scenarios";
import { seedSamples } from "../../../db/seed/samples";
import { now } from "../clock";
import { CommandError, statusOf } from "../commands/error";
import { perform, type Context } from "../commands/perform";
import { resetDb } from "../db/reset";
import type { Db } from "../db/types";
import { emitter } from "../events/bus";
import { acceptAs, act } from "./act";
import { actorLabel, record, withTrace } from "./trace";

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
  const offers = await db.query<{ id: number; driver_id: string; name: string }>(
    "SELECT f.id, f.driver_id, u.name FROM offers f JOIN users u ON u.id = f.driver_id WHERE f.order_id = $1 AND f.status = 'PENDING' ORDER BY random()",
    [orderId],
  );
  const started = performance.now();
  const answers = await Promise.allSettled(
    offers.map(({ id, driver_id, name }) =>
      withTrace({ action: "offer.accept", actor: actorLabel(name, "driver") }, () =>
        perform(db, { userId: driver_id, key: randomUUID(), request: `rush ${id}` }, (context) => act(context, driver_id, "offer.accept", { id })),
      ),
    ),
  );
  const errors = answers.flatMap((a) => (a.status === "rejected" ? [a.reason as unknown] : []));
  const accepted = answers.length - errors.length;
  if (answers.length) recordRush(accepted, errors, Math.round(performance.now() - started));
  const unexpected = errors.find((error) => !(error instanceof CommandError));
  if (unexpected) throw unexpected;
  return { accepted, closed: errors.length };
}

/** 10건의 실제 결과를 센다. 막힌 이유는 화면의 요청과 같은 표로 응답 상태를 정하고, 교착은 DB가 돌려준 오류(40P01)로 센다. */
function recordRush(accepted: number, errors: unknown[], durationMs: number): void {
  const reasons = new Map<string, number>();
  for (const error of errors) {
    const reason = `${statusOf(error)} ${(error as { code?: string }).code ?? "ERROR"}`;
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  const deadlocks = errors.filter((error) => (error as { code?: string }).code === "40P01").length;
  const requested = accepted + errors.length;
  record({
    kind: "rush",
    action: "offer.accept",
    durationMs,
    rush: { requested, accepted, blocked: errors.length, deadlocks },
    summary: [`동시 ${requested}요청 → 확정 ${accepted}건(200)`, ...[...reasons].map(([reason, n]) => `차단 ${n}건(${reason})`), `교착 ${deadlocks}건`].join(" · "),
  });
}
