import type { Role } from "@/domain/actor";
import { PaneLink } from "@/ui/pane";

const LINKS: Record<Role, [string, string][]> = {
  shipper: [
    ["홈", "/"],
    ["내 주문", "/orders"],
    ["지급할 정산", "/settlements"],
  ],
  driver: [
    ["홈", "/"],
    ["내 배차", "/orders"],
    ["받을 정산", "/settlements"],
  ],
  admin: [
    ["관제", "/admin"],
    ["정산", "/admin/settlements"],
  ],
};

export function ServiceNav({ role }: { role: Role }) {
  return (
    <nav className="border-b border-stone-200 bg-white" aria-label="메뉴">
      <ul className="mx-auto flex max-w-3xl gap-6 px-4">
        {LINKS[role].map(([label, href]) => (
          <li key={href}>
            <PaneLink className="flex min-h-11 items-center hover:text-emerald-800" href={href}>
              {label}
            </PaneLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
