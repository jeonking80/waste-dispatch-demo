import { coalesce } from "@/lib/coalesce";
import { now } from "./clock";
import { CommandError } from "./commands/error";
import { expireIfStarted } from "./commands/orders";
import type { Db } from "./db/types";
import { mutate } from "./events/bus";

const SWEEP_MS = 10_000;

/** 운행 시작 시각이 지난 주문의 모집을 마감한다. 주문마다 따로 저장하므로 여러 주문을 함께 잠그지 않는다. */
export async function expireOrders(db: Db): Promise<void> {
  const due = await db.query<{ id: number }>("SELECT id FROM orders WHERE status = 'OPEN' AND starts_at <= $1 ORDER BY id", [now()]);
  for (const { id } of due) {
    await mutate(db, (tx, emit) => expireIfStarted({ tx, emit }, id)).catch((error) => {
      // 그 사이에 데이터를 초기화하면 주문이 사라진다. 나머지는 계속 처리한다.
      if (!(error instanceof CommandError && error.code === "NOT_FOUND")) throw error;
    });
  }
}

/** DB를 열 때 한 번만 부른다. 앞 점검이 끝나지 않았으면 겹쳐 돌지 않는다. */
export function startSweep(db: Db): void {
  const run = coalesce(() => expireOrders(db).catch((error) => console.error("운행 시작 시각 점검 실패", error)));
  void run();
  setInterval(() => void run(), SWEEP_MS).unref();
}
