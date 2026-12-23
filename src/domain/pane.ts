/**
 * 시연 보드의 칸. 한 브라우저에서 세 계정이 동시에 로그인하도록 주소 앞부분으로 칸을 나눈다.
 * 예: /pane/2/orders → 2번 칸의 /orders
 */
export const PANES = ["1", "2", "3"] as const;
export type Pane = (typeof PANES)[number];

export const PANE_HEADER = "x-wdd-pane";

export function isPane(value: string | null | undefined): value is Pane {
  return PANES.includes(value as Pane);
}

export function panePrefix(pane: Pane | null): string {
  return pane ? `/pane/${pane}` : "";
}

/** 칸 주소가 아니면 null, 칸 주소면 칸 번호와 원래 경로를 돌려준다. */
export function parsePanePath(pathname: string): { pane: Pane | null; path: string } | null {
  if (pathname !== "/pane" && !pathname.startsWith("/pane/")) return null;
  const [, , pane, ...rest] = pathname.split("/");
  return { pane: isPane(pane) ? pane : null, path: `/${rest.join("/")}` };
}
