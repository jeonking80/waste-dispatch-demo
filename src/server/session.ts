import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { HOME, LOGIN, scopeOf, type Account, type Scope } from "@/domain/accounts";
import { PANE_HEADER, isPane, panePrefix, type Pane } from "@/domain/pane";
import { ACCOUNT_COLUMNS } from "./accounts";
import { now } from "./clock";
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

export async function login(account: Account): Promise<void> {
  const scope = scopeOf(account.role);
  const pane = await currentPane();
  const token = randomBytes(32).toString("base64url");
  const db = await getDb();
  const jar = await cookies();
  // 계정을 바꾸면 이전 로그인은 더 쓸 수 없게 한다.
  const previous = jar.get(cookieName(scope, pane))?.value;
  if (previous) await db.query("DELETE FROM sessions WHERE token_hash = $1", [hash(previous)]);
  await db.query("INSERT INTO sessions (token_hash, scope, user_id, expires_at) VALUES ($1, $2, $3, $4)", [
    hash(token),
    scope,
    account.id,
    new Date(now().getTime() + MAX_AGE_SECONDS * 1000),
  ]);
  jar.set(cookieName(scope, pane), token, {
    httpOnly: true,
    sameSite: "lax",
    path: panePrefix(pane) || "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/**
 * 이 요청의 로그인을 확인하는 함수를 만든다. 요청이 끝난 뒤에도 부를 수 있어서,
 * 오래 열어 두는 연결이 로그인이 아직 살아 있는지 다시 확인할 때 쓴다.
 */
export async function sessionOf(scope: Scope): Promise<() => Promise<Account | null>> {
  const token = (await cookies()).get(cookieName(scope, await currentPane()))?.value;
  return async () => (token ? accountOf(scope, token) : null);
}

export const currentAccount = async (scope: Scope): Promise<Account | null> => (await sessionOf(scope))();

async function accountOf(scope: Scope, token: string): Promise<Account | null> {
  const [account] = await (await getDb()).query<Account>(
    `SELECT ${ACCOUNT_COLUMNS} FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN organizations o ON o.id = u.org_id
     WHERE s.token_hash = $1 AND s.scope = $2 AND s.expires_at > $3`,
    [hash(token), scope, now()],
  );
  // 세션이 어느 쪽 것인지와 별개로, 계정의 역할이 그쪽에 맞는지도 확인한다.
  return account && scopeOf(account.role) === scope ? account : null;
}

/**
 * 이미 로그인했으면 그 계정의 첫 화면으로 보낸다. 다른 탭에서 계정을 바꾸는 순간에 화면을 다시 조회하면
 * 지워진 이전 로그인으로 조회해 계정 선택 화면으로 오는데, 새 로그인이 있으므로 여기 머물 이유가 없다.
 */
export async function leaveLogin(scope: Scope): Promise<void> {
  if (await currentAccount(scope)) redirect(panePrefix(await currentPane()) + HOME[scope]);
}

/** 로그인한 계정. 로그인하지 않았으면 같은 칸의 계정 선택 화면으로 보낸다. */
export async function requireAccount(scope: Scope): Promise<Account> {
  return (await currentAccount(scope)) ?? redirect(panePrefix(await currentPane()) + LOGIN[scope]);
}
