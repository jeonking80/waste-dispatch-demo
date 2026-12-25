import { TruckLogo } from "@/ui/icons";
import { MenuLink, PaneLink } from "@/ui/pane";
import { DemoBadge } from "@/ui/parts";
import { Unread } from "./unread";

const MENU = [
  ["홈", "/"],
  ["내 주문", "/orders"],
  ["지급할 정산", "/settlements"],
  ["알림", "/notifications"],
  ["내 정보", "/me"],
] as const;

/** 배출자 업무 포털. 위쪽에 브랜드 막대와 메뉴를 둔다. */
export function ShipperShell({ orgName, switcher, unread, children }: { orgName: string | null; switcher: React.ReactNode; unread: number; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-app print:bg-white">
      <header className="border-b border-line bg-white print:border-0">
        <div className="bg-banner text-white print:bg-white print:text-ink">
          <div className="mx-auto flex h-14 max-w-5xl items-center gap-2.5 px-4 sm:px-6">
            {/* 300px 안팎에서는 로고를 빼서 배지와 계정 선택이 겹치지 않게 한다. */}
            <PaneLink className="shrink-0 max-[339px]:hidden print:hidden" href="/" aria-label="스마트배차 처음으로">
              <TruckLogo />
            </PaneLink>
            <div className="mr-auto flex shrink-0 flex-col items-start sm:flex-row sm:items-center sm:gap-3">
              <p className="text-[1.0625rem] leading-5 font-extrabold tracking-tight whitespace-nowrap">
                스마트배차 <span className="hidden font-medium text-blue-200 sm:inline print:text-ink-soft">업체 포털</span>
              </p>
              <DemoBadge className="-ml-1.5 text-blue-100 sm:ml-0 sm:bg-white/10 print:bg-white print:text-ink" />
            </div>
            {switcher ?? <p className="text-sm font-medium text-blue-100 print:hidden">{orgName}</p>}
          </div>
        </div>
        <nav className="print:hidden" aria-label="메뉴">
          <ul className="mx-auto flex max-w-5xl flex-wrap justify-between gap-x-3 px-4 text-sm sm:justify-start sm:gap-x-8 sm:px-6 sm:text-base">
            {MENU.map(([label, href]) => (
              <li key={href}>
                <MenuLink
                  className="flex min-h-12 items-center gap-1 border-b-[3px] border-transparent font-semibold whitespace-nowrap text-ink-soft hover:text-ink aria-[current=page]:border-brand aria-[current=page]:text-brand"
                  href={href}
                >
                  {label} {href === "/notifications" && <Unread count={unread} />}
                </MenuLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      {children}
    </div>
  );
}
