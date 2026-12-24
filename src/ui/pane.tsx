"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, use, useCallback, type ComponentProps } from "react";

const PanePrefix = createContext("");

export function PaneProvider({ prefix, children }: { prefix: string; children: React.ReactNode }) {
  return <PanePrefix value={prefix}>{children}</PanePrefix>;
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
