import { DEMO_ACCOUNTS } from "@/domain/accounts";
import { demoOnly, notFound } from "@/server/http";
import { login } from "@/server/session";

export const POST = demoOnly(async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { accountId?: unknown } | null;
  const account = DEMO_ACCOUNTS.find((a) => a.id === body?.accountId);
  if (!account) return notFound();
  await login(account);
  return Response.json({ account });
});
