import type { Role } from "@/domain/actor";
import { PaneLink } from "@/ui/pane";

const LINKS: Record<Role, [string, string][]> = {
  shipper: [
    ["홈", "/"],
    ["내 주문", "/orders"],
    ["지급할 정산", "/settlements"],
    ["알림", "/notifications"],
    ["내 정보", "/me"],
  ],
  driver: [
    ["홈", "/"],
    ["내 배차", "/orders"],
    ["받을 정산", "/settlements"],
    ["알림", "/notifications"],
    ["내 정보", "/me"],
  ],
  admin: [
    ["관제", "/admin"],
    ["주문", "/admin/orders"],
    ["검수", "/admin/reviews"],
    ["정산", "/admin/settlements"],
    ["회원", "/admin/members"],
    ["기록", "/admin/logs"],
  ],
};

export function ServiceNav({ role, unread }: { role: Role; unread: number }) {
  return (
    <nav className="border-b border-stone-200 bg-white print:hidden" aria-label="메뉴">
      <ul className="mx-auto flex max-w-3xl flex-wrap gap-x-4 px-4 sm:gap-x-6">
        {LINKS[role].map(([label, href]) => (
          <li key={href}>
            <PaneLink className="flex min-h-11 items-center gap-1 whitespace-nowrap hover:text-emerald-800" href={href}>
              {label}{" "}
              {href === "/notifications" && unread > 0 && (
                <span className="rounded-full bg-amber-200 px-1.5 text-sm font-medium text-amber-950">
                  <span aria-hidden="true">{unread}</span>
                  <span className="sr-only">{`${unread}건 읽지 않음`}</span>
                </span>
              )}
            </PaneLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
