import type { Scope } from "@/domain/accounts";
import { isDemoMode } from "./config";
import { getDb } from "./db";
import { eventStream } from "./events/stream";
import { currentAccount } from "./session";

export const unauthorized = () => Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
export const notFound = () => Response.json({ error: "찾을 수 없습니다." }, { status: 404 });

/** 시연 모드가 꺼지면 데모 API는 없는 주소처럼 동작한다. */
export function demoOnly<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A) => (isDemoMode() ? handler(...args) : notFound());
}

export const meHandler = (scope: Scope) => async () => {
  const account = await currentAccount(scope);
  return account ? Response.json({ account }, { headers: { "Cache-Control": "no-store" } }) : unauthorized();
};

export const eventsHandler = (scope: Scope) => async (request: Request) =>
  (await currentAccount(scope)) ? eventStream(request, await getDb()) : unauthorized();
