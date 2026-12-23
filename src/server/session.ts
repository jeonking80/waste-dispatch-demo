import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { DEMO_ACCOUNTS, type DemoAccount, type Scope } from "@/domain/accounts";
import { PANE_HEADER, isPane, panePrefix, type Pane } from "@/domain/pane";
import { getDb } from "./db";

const MAX_AGE_SECONDS = 60 * 60 * 12;

export async function currentPane(): Promise<Pane | null> {
  const value = (await headers()).get(PANE_HEADER);
  return isPane(value) ? value : null;
}

/** 서비스와 관리자, 그리고 칸마다 다른 쿠키를 쓴다. */
function cookieName(scope: Scope, pane: Pane | null): string {
  return pane ? `wdd_${scope}_p${pane}` : `wdd_${scope}`;
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function login(account: DemoAccount): Promise<void> {
  const pane = await currentPane();
  const token = randomBytes(32).toString("base64url");
  const db = await getDb();
  const jar = await cookies();
  // 계정을 바꾸면 이전 로그인은 더 쓸 수 없게 한다.
  const previous = jar.get(cookieName(account.scope, pane))?.value;
  if (previous) await db.query("DELETE FROM sessions WHERE token_hash = $1", [hash(previous)]);
  await db.query("INSERT INTO sessions (token_hash, scope, account_id, expires_at) VALUES ($1, $2, $3, $4)", [
    hash(token),
    account.scope,
    account.id,
    new Date(Date.now() + MAX_AGE_SECONDS * 1000),
  ]);
  jar.set(cookieName(account.scope, pane), token, {
    httpOnly: true,
    sameSite: "lax",
    path: panePrefix(pane) || "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function currentAccount(scope: Scope): Promise<DemoAccount | null> {
  const token = (await cookies()).get(cookieName(scope, await currentPane()))?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.query<{ account_id: string }>(
    "SELECT account_id FROM sessions WHERE token_hash = $1 AND scope = $2 AND expires_at > $3",
    [hash(token), scope, new Date()],
  );
  return DEMO_ACCOUNTS.find((a) => a.id === row?.account_id && a.scope === scope) ?? null;
}
