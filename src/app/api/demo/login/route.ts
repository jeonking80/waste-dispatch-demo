import { findAccount } from "@/server/accounts";
import { demoOnly, notFound } from "@/server/http";
import { login } from "@/server/session";

export const POST = demoOnly(async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { accountId?: unknown } | null;
  const account = await findAccount(body?.accountId);
  if (!account) return notFound();
  await login(account);
  return Response.json({ account });
});
