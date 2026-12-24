import { actorOf, type Scope } from "@/domain/accounts";
import type { CommandName } from "@/domain/activity";
import { COMMANDS } from "./commands/catalog";
import { isDemoMode } from "./config";
import { getDb } from "./db";
import { actorLabel, traceApi } from "./demo/trace";
import { eventStream } from "./events/stream";
import { CommandError, statusOf } from "./commands/error";
import { perform } from "./commands/perform";
import { currentAccount, sessionOf } from "./session";

export const unauthorized = () => Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
export const notFound = () => Response.json({ error: "찾을 수 없습니다." }, { status: 404 });

/** 처리하지 못한 이유를 화면이 보여 줄 수 있는 응답으로 바꾼다. 예상하지 못한 오류는 그대로 던진다. */
export function errorResponse(error: unknown): Response {
  if (!(error instanceof CommandError)) throw error;
  const { code, message, current } = error;
  return Response.json({ code, error: message, current }, { status: statusOf(error) });
}

/** 시연 모드가 꺼지면 데모 API는 없는 주소처럼 동작한다. */
export function demoOnly<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A) => (isDemoMode() ? handler(...args) : notFound());
}

export const meHandler = (scope: Scope) => async () => {
  const account = await currentAccount(scope);
  return account ? Response.json({ account }, { headers: { "Cache-Control": "no-store" } }) : unauthorized();
};

export const eventsHandler = (scope: Scope) => async (request: Request) => {
  const session = await sessionOf(scope);
  const account = await session();
  return account ? eventStream(request, await getDb(), actorOf(account), async () => (await session()) !== null) : unauthorized();
};

/** 업무 명령 1건. 화면은 요청마다 만든 번호를 Idempotency-Key로 보낸다. */
export const commandHandler = (scope: Scope) => async (request: Request, { params }: { params: Promise<{ action: string }> }) => {
  const account = await currentAccount(scope);
  const { action } = await params;
  const command = Object.hasOwn(COMMANDS[scope], action) ? COMMANDS[scope][action as CommandName] : undefined;
  const meta = {
    method: request.method,
    path: `/api/${scope}/commands/${action.slice(0, 40)}`,
    action: command && (action as CommandName),
    actor: account ? actorLabel(account.name, account.role) : undefined,
  };
  return traceApi(meta, async () => {
    if (!account) return unauthorized();
    if (!command) return notFound();

    const body: unknown = await request.json().catch(() => null);
    try {
      if (typeof body !== "object" || body === null || Array.isArray(body)) throw new CommandError("INVALID", "요청 형식이 올바르지 않습니다.");
      const key = request.headers.get("idempotency-key") ?? "";
      if (key.length > 100) throw new CommandError("INVALID", "요청 번호가 너무 깁니다.");
      const result = await perform(await getDb(), { userId: account.id, key, request: `${action} ${JSON.stringify(body)}` }, (context) =>
        command(context, actorOf(account), body as Record<string, unknown>),
      );
      return Response.json({ result });
    } catch (error) {
      return errorResponse(error);
    }
  });
};
