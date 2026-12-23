import { NextResponse, type NextRequest } from "next/server";
import { PANE_HEADER, parsePanePath } from "@/domain/pane";
import { isDemoMode } from "@/server/config";

const isUnder = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  // 칸 번호는 주소로만 정한다. 밖에서 보낸 값은 믿지 않는다.
  headers.delete(PANE_HEADER);

  const target = parsePanePath(request.nextUrl.pathname);
  if (!target) return NextResponse.next({ request: { headers } });

  const nested = isUnder(target.path, "/pane") || isUnder(target.path, "/demo");
  if (!isDemoMode() || !target.pane || nested) return new NextResponse("찾을 수 없습니다.", { status: 404 });

  headers.set(PANE_HEADER, target.pane);
  const url = request.nextUrl.clone();
  url.pathname = target.path;
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
