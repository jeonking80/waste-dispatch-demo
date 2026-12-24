"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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

/** 앱 안의 이동은 모두 이 링크를 쓴다. next/link를 바로 쓰면 칸을 벗어난다. */
export function PaneLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const url = usePaneUrl();
  return <Link href={url(href)} {...props} />;
}
