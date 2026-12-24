"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, use, useCallback, useSyncExternalStore, type ComponentProps } from "react";

const PanePrefix = createContext("");

const never = () => () => {};

/**
 * 페이지를 새로 열면 화면이 보인 뒤에 스크립트가 연결된다. 그 사이에 누른 버튼은 무시되고, 계정 목록은 이름만 바뀌어 보인다.
 * 그래서 준비될 때까지 누를 수 없게 한다.
 */
export function PaneProvider({ prefix, children }: { prefix: string; children: React.ReactNode }) {
  const ready = useSyncExternalStore(never, () => true, () => false);
  return (
    <PanePrefix value={prefix}>
      <div inert={!ready} aria-disabled={!ready || undefined}>
        {children}
      </div>
    </PanePrefix>
  );
}

/** 시연 보드의 칸 안에서도 같은 칸에 머무르는 주소를 만든다. */
export function usePaneUrl(): (path: string) => string {
  const prefix = use(PanePrefix);
  return (path) => prefix + path;
}

/** 같은 칸 안에서 이동하거나 화면 내용을 다시 조회한다. */
export function usePaneRouter() {
  const prefix = use(PanePrefix);
  const router = useRouter();
  return {
    push: useCallback((path: string) => router.push(prefix + path), [router, prefix]),
    refresh: router.refresh,
  };
}

/** 칸 앞부분을 뺀 지금 주소. 서버와 브라우저에서 같은 값이 나온다. */
export function usePanePath(): string {
  const prefix = use(PanePrefix);
  const path = usePathname();
  return (prefix && (path === prefix || path.startsWith(`${prefix}/`)) ? path.slice(prefix.length) : path) || "/";
}

/** 앱 안의 이동은 모두 이 링크를 쓴다. next/link를 바로 쓰면 칸을 벗어난다. */
export function PaneLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const url = usePaneUrl();
  return <Link href={url(href)} {...props} />;
}

/** 메뉴의 링크. 지금 있는 화면이면 aria-current로 알리고, 모양은 aria-[current=page]로 바꾼다. */
export function MenuLink({ href, ...props }: ComponentProps<typeof PaneLink>) {
  const path = usePanePath();
  const home = href === "/" || href === "/admin";
  const here = path === href || (!home && path.startsWith(`${href}/`));
  return <PaneLink href={href} aria-current={here ? "page" : undefined} {...props} />;
}
