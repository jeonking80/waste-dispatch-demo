import { now } from "../clock";
import type { Db, Queryable } from "../db/types";
import { mutate, type Emit } from "../events/bus";
import { CommandError } from "./error";

export interface Context {
  tx: Queryable;
  emit: Emit;
}

/** 다시 보냈을 때도 처음과 똑같이 답하도록 JSON으로 저장해도 바뀌지 않는 값만 돌려준다. 시각은 문자열로 바꿔서 준다. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

interface Request {
  userId: string;
  /** 화면이 요청마다 만드는 번호. 같은 번호로 다시 보내면 처음 결과를 그대로 돌려준다. */
  key: string;
  /** 요청 내용. 같은 번호로 다른 요청을 보내면 거부한다. */
  request: string;
}

/**
 * 상태를 바꾸는 요청 1건을 한 트랜잭션으로 처리한다.
 * 실패하면 요청 번호도 함께 되돌리므로 같은 번호로 다시 시도할 수 있다.
 */
export async function perform<T extends Json | void>(db: Db, { userId, key, request }: Request, fn: (context: Context) => Promise<T>): Promise<T> {
  if (!key.trim()) throw new CommandError("INVALID", "요청 번호가 없습니다.");
  const work = mutate(db, async (tx, emit) => {
    // 같은 번호의 요청이 처리 중이면 그 요청이 끝날 때까지 여기서 기다린다.
    const [mine] = await tx.query(
      "INSERT INTO idempotency_keys (user_id, key, request, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING key",
      [userId, key, request, now()],
    );
    if (!mine) {
      const [done] = await tx.query<{ request: string; response: { result: T } }>(
        "SELECT request, response FROM idempotency_keys WHERE user_id = $1 AND key = $2",
        [userId, key],
      );
      if (done!.request !== request) throw new CommandError("INVALID", "이미 다른 요청에 쓴 번호입니다.");
      return done!.response.result;
    }
    const result = await fn({ tx, emit });
    await tx.query("UPDATE idempotency_keys SET response = $3 WHERE user_id = $1 AND key = $2", [userId, key, JSON.stringify({ result })]);
    return result;
  });
  return work.catch((error) => {
    // 같은 시간대의 배차가 겹치는 것은 DB가 막는다.
    if (error?.code === "23P01" && error.constraint === "dispatches_no_overlap") throw new CommandError("BLOCKED", "같은 시간대에 이미 확정된 배차가 있습니다.");
    throw error;
  });
}
