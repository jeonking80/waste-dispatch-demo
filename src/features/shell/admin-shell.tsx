import type { Pending } from "@/server/queries";
import { CalculatorIcon, ClipboardIcon, GaugeIcon, ListIcon, ShieldIcon, TruckLogo, UserIcon, UsersIcon } from "@/ui/icons";
import { MenuLink } from "@/ui/pane";
import { DemoBadge } from "@/ui/parts";

const MENU = [
  ["관제", "/admin", GaugeIcon, null],
  ["주문", "/admin/orders", ClipboardIcon, "orders"],
  ["검수", "/admin/reviews", ShieldIcon, "reviews"],
  ["정산", "/admin/settlements", CalculatorIcon, "settlements"],
  ["회원", "/admin/members", UsersIcon, "members"],
  ["기록", "/admin/logs", ListIcon, null],
] as const;

/**
 * 관제 백오피스. 넓은 화면에서는 왼쪽에 고정한 메뉴, 좁은 화면에서는 위쪽 막대가 된다.
 * 계정 바꾸기는 하나만 두고, 넓은 화면에서는 제목 줄의 오른쪽 위로 옮겨 놓는다.
 */
export function AdminShell({ name, switcher, pending, children }: { name: string; switcher: React.ReactNode; pending: Pending; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-desk lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] print:block print:bg-white">
      <div className="bg-navy text-slate-50 lg:sticky lg:top-0 lg:z-20 lg:flex lg:h-dvh lg:flex-col print:bg-white print:text-ink">
        <div className="flex h-14 items-center gap-2.5 px-4 lg:h-16 lg:px-5">
          <TruckLogo className="size-8 print:hidden" />
          <div className="mr-auto">
            <p className="text-[1.0625rem] leading-5 font-extrabold tracking-tight whitespace-nowrap">
              스마트배차 <span className="text-blue-300 print:text-ink">관제</span>
            </p>
            <span className="flex items-center lg:fixed lg:top-0 lg:right-46 lg:h-16">
              <DemoBadge className="-ml-1.5 text-slate-300 lg:ml-0 lg:bg-slate-100 lg:text-ink-soft print:text-ink" />
            </span>
          </div>
          <div className="min-w-0 lg:fixed lg:top-3 lg:right-6 lg:w-36">{switcher}</div>
        </div>
        <nav className="border-t border-white/10 print:hidden" aria-label="메뉴">
          <ul className="grid grid-cols-6 gap-0.5 px-1.5 py-1.5 lg:grid-cols-1 lg:gap-1 lg:px-3 lg:py-4">
            {MENU.map(([label, href, Icon, key]) => (
              <li key={href}>
                <MenuLink
                  className="relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white aria-[current=page]:bg-brand aria-[current=page]:text-slate-50 lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3.5 lg:text-[0.9375rem]"
                  href={href}
                >
                  <Icon className="size-5" />
                  {label}
                  {/* 메뉴 이름은 그대로 읽히도록 건수는 눈에만 보인다. 각 화면의 제목 옆에도 건수가 있다. */}
                  {key && pending[key] > 0 && (
                    <span className="absolute top-0.5 left-1/2 ml-1.5 rounded-full bg-red-600 px-1.5 text-[0.6875rem] leading-4 font-bold text-white tabular-nums lg:static lg:ml-auto lg:text-xs lg:leading-5" aria-hidden="true">
                      {pending[key]}
                    </span>
                  )}
                </MenuLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto hidden items-center gap-3 border-t border-white/10 px-5 py-4 lg:flex print:hidden">
          <span className="flex size-9 items-center justify-center rounded-full bg-white/10">
            <UserIcon />
          </span>
          <p className="text-sm leading-tight font-semibold">
            {name}
            <span className="block pt-0.5 font-normal text-slate-300">운영 관제</span>
          </p>
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
