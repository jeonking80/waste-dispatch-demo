import { BellIcon, CalculatorIcon, ClipboardIcon, HomeIcon, TruckLogo, UserIcon } from "@/ui/icons";
import { MenuLink, PaneLink } from "@/ui/pane";
import { DemoBadge } from "@/ui/parts";
import { Unread } from "./unread";

const TABS = [
  ["홈", "/", HomeIcon],
  ["내 배차", "/orders", ClipboardIcon],
  ["받을 정산", "/settlements", CalculatorIcon],
  ["알림", "/notifications", BellIcon],
  ["내 정보", "/me", UserIcon],
] as const;

/** 기사 모바일 앱. 넓은 화면에서 열어도 휴대폰 폭으로 가운데에 보여 준다. */
export function DriverShell({ switcher, unread, children }: { switcher: React.ReactNode; unread: number; children: React.ReactNode }) {
  return (
    <div className="sm:bg-slate-200/70 print:bg-white">
      <div className="mx-auto min-h-dvh max-w-[430px] bg-app pb-20 shadow-xl sm:border-x sm:border-slate-200 print:max-w-none print:border-0 print:pb-0 print:shadow-none">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-white px-3 print:static">
          <PaneLink className="shrink-0 print:hidden" href="/" aria-label="스마트배차 처음으로">
            <TruckLogo />
          </PaneLink>
          <div className="mr-auto">
            <p className="text-[1.0625rem] leading-5 font-extrabold tracking-tight">스마트배차</p>
            <DemoBadge className="-ml-0.5 !px-0.5 text-ink-soft" />
          </div>
          {switcher}
          {/* 아래 메뉴의 알림과 같은 곳으로 간다. 화면 낭독기에는 한 번만 읽힌다. */}
          <PaneLink className="relative flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-slate-100 print:hidden" href="/notifications" aria-hidden="true" tabIndex={-1}>
            <BellIcon className="size-6" />
            {unread > 0 && <span className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-white bg-red-500" />}
          </PaneLink>
        </header>
        {children}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[430px] border-t border-line bg-white sm:border-x print:hidden" aria-label="메뉴">
        <ul className="grid grid-cols-5">
          {TABS.map(([label, href, Icon]) => (
            <li key={href}>
              <MenuLink
                className="relative flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-slate-500 hover:text-ink aria-[current=page]:text-brand"
                href={href}
              >
                <Icon className="size-6" />
                <span>{label}</span>{" "}
                {href === "/notifications" && <Unread count={unread} className="absolute top-1.5 left-1/2 ml-1" />}
              </MenuLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
