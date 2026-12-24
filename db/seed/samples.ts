import type { CommandName } from "@/domain/activity";
import { addDays, kstDate } from "@/domain/schedule";
import { now, runAt } from "@/server/clock";
import { acceptAs, act, pendingOffer } from "@/server/demo/act";
import type { Queryable } from "@/server/db/types";
import { emitter } from "@/server/events/bus";

const NORMAL = { location: "ARRIVED", evidence: ["PHOTO", "TICKET"] };

/** 만들어진 뒤에 번호가 정해지는 것 */
interface Ref {
  id: number;
}

/**
 * 샘플 주문 14건. 설계안 2-9. 주문·제안·배차·정산의 모든 상태와 표시 4가지가 1건 이상 보인다.
 *
 * 표에 바로 넣지 않고 화면과 같은 명령을 그때의 시각으로 실행하므로 기록, 알림, 정산 금액이 서로 맞는다.
 * 날짜는 실행한 날이 기준이다. 시연 시나리오와 부딪히지 않도록 기사 01~03은 오늘 이후의 배차가 없고,
 * 내일 이후에 확정된 배차는 기사 11의 것뿐이다.
 */
export async function seedSamples(tx: Queryable): Promise<void> {
  const context = { tx, emit: emitter(tx) };
  const seededAt = now();
  const today = kstDate(seededAt);
  const day = (days: number, time: string) => new Date(`${addDays(today, days)}T${time}:00+09:00`);
  const ago = (minutes: number) => new Date(seededAt.getTime() - minutes * 60_000);

  const steps: { at: Date; run: () => Promise<void> }[] = [];
  /** at에 일어날 일을 적어 둔다. 모두 적은 뒤 시각 순서로 실행한다. */
  const plan = (at: Date, run: () => Promise<unknown>): Ref => {
    const ref: Ref = { id: 0 };
    steps.push({
      at,
      run: async () => {
        const result = await run();
        if (typeof result === "number") ref.id = result;
      },
    });
    return ref;
  };
  const order = (at: Date, shipper: string, loading: string, unloading: string, date: number, slot: number, fare: number, more: { wasteType?: string; tonnage?: number; count?: number } = {}) =>
    plan(at, () =>
      act(context, shipper, "order.create", {
        loadingSiteId: loading, unloadingSiteId: unloading, wasteType: "CONCRETE", tonnage: 15, count: 1, ...more, date: addDays(today, date), slot, fare,
      }),
    );
  const accept = (at: Date, driver: string, from: Ref) => plan(at, () => acceptAs(context, driver, from.id));
  const then = (at: Date, who: string, action: CommandName, target: Ref | null, more: object = {}) =>
    plan(at, () => act(context, who, action, { ...(target && { id: target.id }), ...more }));
  /** 수락부터 정산 확정까지 마친 정산. 운행일(date)에 모두 끝난다. */
  const settled = (shipper: string, driver: string, from: Ref, date: number) => {
    const run = accept(day(date - 1, "09:25"), driver, from);
    then(day(date, "10:05"), driver, "dispatch.start", run);
    then(day(date, "11:50"), driver, "dispatch.report", run, NORMAL);
    then(day(date, "15:10"), shipper, "dispatch.confirm", run);
    return then(day(date, "17:20"), "admin-01", "dispatch.settle", run);
  };

  // 끝난 주문 5건: 정산 완료, 연체와 계좌 변경됨, 일부 지급, 수령 확인 대기(소속 업체), 이의 처리 중
  const s1 = settled("shipper-a", "driver-01", order(day(-13, "09:10"), "shipper-a", "loading-01", "unloading-01", -12, 2, 240_000), -12);
  then(day(-10, "10:00"), "shipper-a", "settlement.pay", s1, { amount: 240_000 });
  then(day(-10, "11:30"), "driver-01", "settlement.receive", s1);

  settled("shipper-a", "driver-03", order(day(-11, "09:12"), "shipper-a", "loading-02", "unloading-02", -10, 2, 260_000), -10);
  then(day(-6, "09:40"), "driver-03", "account.request", null);
  plan(day(-5, "14:00"), async () => {
    const [account] = await tx.query("SELECT id FROM payout_accounts WHERE payee_user_id = 'driver-03' AND status = 'REVIEW'");
    await act(context, "admin-01", "account.approve", account);
  });

  const s3 = settled("shipper-b", "driver-02", order(day(-9, "09:15"), "shipper-b", "loading-03", "unloading-01", -8, 3, 300_000), -8);
  then(day(-3, "10:20"), "shipper-b", "settlement.pay", s3, { amount: 150_000 });

  const s4 = settled("shipper-a", "driver-08", order(day(-8, "09:05"), "shipper-a", "loading-01", "unloading-02", -7, 2, 280_000), -7);
  then(day(-2, "10:40"), "shipper-a", "settlement.pay", s4, { amount: 280_000 });

  const s5 = settled("shipper-c", "driver-05", order(day(-6, "09:08"), "shipper-c", "loading-05", "unloading-01", -5, 2, 230_000), -5);
  then(day(-2, "13:15"), "driver-05", "settlement.dispute", s5, { reason: "WRONG_QUANTITY" });

  // 취소한 주문
  const cancelled = order(day(-4, "10:30"), "shipper-b", "loading-03", "unloading-01", -1, 3, 270_000, { wasteType: "MIXED" });
  then(day(-3, "15:00"), "shipper-b", "order.cancel", cancelled, { reason: "SCHEDULE_CHANGED" });

  // 정산 확정을 기다리는 배차
  const verified = accept(day(-3, "11:20"), "driver-02", order(day(-3, "11:00"), "shipper-a", "loading-02", "unloading-02", -2, 2, 250_000, { wasteType: "ASPHALT" }));
  then(day(-2, "10:02"), "driver-02", "dispatch.start", verified);
  then(day(-2, "11:45"), "driver-02", "dispatch.report", verified, NORMAL);
  then(day(-2, "14:30"), "shipper-a", "dispatch.confirm", verified);

  // 확인이 필요한 보고와 보완을 요청한 보고
  const away = accept(day(-2, "09:50"), "driver-07", order(day(-2, "09:30"), "shipper-c", "loading-05", "unloading-01", -1, 1, 220_000, { wasteType: "WOOD" }));
  then(day(-1, "08:10"), "driver-07", "dispatch.start", away);
  then(day(-1, "09:45"), "driver-07", "dispatch.report", away, { ...NORMAL, location: "AWAY" });

  const rework = accept(day(-2, "13:40"), "driver-06", order(day(-2, "13:20"), "shipper-b", "loading-04", "unloading-03", -1, 2, 290_000));
  then(day(-1, "10:05"), "driver-06", "dispatch.start", rework);
  then(day(-1, "11:40"), "driver-06", "dispatch.report", rework, { ...NORMAL, evidence: ["TICKET"] });
  then(day(-1, "12:20"), "admin-01", "dispatch.requestRework", rework, { reason: "PHOTO_MISSING" });

  // 오늘 운행: 확인 대기, 운행 중, 배차 확정
  const reported = accept(day(-1, "09:20"), "driver-04", order(day(-1, "09:02"), "shipper-a", "loading-01", "unloading-01", 0, 1, 245_000));
  then(ago(90), "driver-04", "dispatch.start", reported);
  then(ago(25), "driver-04", "dispatch.report", reported, NORMAL);

  const pair = order(day(-1, "09:30"), "shipper-a", "loading-01", "unloading-01", 0, 2, 255_000, { count: 2 });
  const running = accept(day(-1, "09:41"), "driver-09", pair);
  accept(day(-1, "09:55"), "driver-10", pair);
  then(ago(40), "driver-09", "dispatch.start", running);

  // 내일 이후: 배차 확정, 거절과 취소 뒤 다시 모집 중, 배차 지연
  accept(day(-1, "10:25"), "driver-11", order(day(-1, "10:10"), "shipper-b", "loading-04", "unloading-03", 1, 2, 380_000, { wasteType: "ASPHALT", tonnage: 25 }));

  const reopened = order(day(-1, "10:45"), "shipper-a", "loading-01", "unloading-01", 2, 1, 265_000, { count: 2 });
  plan(day(-1, "10:52"), async () => act(context, "driver-04", "offer.decline", { id: await pendingOffer(context, "driver-04", reopened.id), reason: "DISTANCE" }).then(() => undefined));
  then(day(-1, "13:05"), "driver-05", "dispatch.cancel", accept(day(-1, "11:10"), "driver-05", reopened), { reason: "VEHICLE_TROUBLE" });

  order(day(-1, "11:30"), "shipper-c", "loading-06", "unloading-03", 1, 4, 360_000, { wasteType: "WOOD", tonnage: 25 });

  // 심사를 기다리는 계좌. 회원 심사는 기사 12가 기다린다.
  then(day(-1, "13:30"), "driver-07", "account.request", null);

  for (const { at, run } of steps.sort((a, b) => a.at.getTime() - b.at.getTime())) await runAt(at, run);
  await tx.query("UPDATE notifications SET read_at = $1 WHERE created_at < $1", [day(-1, "00:00")]);
}
