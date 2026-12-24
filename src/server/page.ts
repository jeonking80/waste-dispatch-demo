import { notFound } from "next/navigation";
import { actorOf, type Scope } from "@/domain/accounts";
import { getDb } from "./db";
import { requireAccount } from "./session";

/** 화면이 늘 쓰는 것: 로그인한 계정, 권한 판단에 쓰는 값, DB */
export async function pageContext(scope: Scope) {
  const account = await requireAccount(scope);
  return { account, actor: actorOf(account), db: await getDb() };
}

/** 주소의 번호. 번호가 아니면 없는 화면으로 답한다. */
export async function pageId(params: Promise<{ id: string }>): Promise<number> {
  const { id } = await params;
  return /^[1-9]\d{0,8}$/.test(id) ? Number(id) : notFound();
}
