import type { Scope } from "@/domain/accounts";
import { isDemoMode } from "./config";
import { getDb } from "./db";
import { eventStream } from "./events/stream";
import { CommandError } from "./commands/error";
import { currentAccount } from "./session";

export const unauthorized = () => Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
export const notFound = () => Response.json({ error: "찾을 수 없습니다." }, { status: 404 });

const ERROR_STATUS: Record<CommandError["code"], number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  ALREADY_HANDLED: 409,
  BLOCKED: 409,
  INVALID: 422,
  INVALID_REASON: 422,
};

/** 처리하지 못한 이유를 화면이 보여 줄 수 있는 응답으로 바꾼다. 예상하지 못한 오류는 그대로 던진다. */
export function errorResponse(error: unknown): Response {
  if (!(error instanceof CommandError)) throw error;
  const { code, message, current } = error;
  return Response.json({ code, error: message, current }, { status: ERROR_STATUS[code] });
}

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
