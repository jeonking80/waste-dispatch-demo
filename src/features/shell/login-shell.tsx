import type { Scope } from "@/domain/accounts";
import { TruckLogo } from "@/ui/icons";
import { DemoBadge } from "@/ui/parts";

const LOOK = {
  service: { page: "bg-app", card: "border border-line bg-white shadow-xl", head: "bg-linear-to-br from-banner to-banner-light", name: "스마트배차", line: "건설폐기물 운반, 등록부터 정산까지 한 번에" },
  admin: { page: "bg-navy", card: "bg-white shadow-2xl", head: "border-b-4 border-brand bg-slate-900", name: "스마트배차 관제", line: "운영 담당자 전용 콘솔" },
};

/** 로그인하기 전의 화면. 서비스와 관제가 다른 제품으로 보이게 한다. */
export function LoginShell({ scope, switcher, children }: { scope: Scope; switcher: React.ReactNode; children: React.ReactNode }) {
  const look = LOOK[scope];
  return (
    <div className={`flex min-h-dvh flex-col ${look.page}`}>
      <header className="flex h-14 items-center justify-between gap-3 px-4">
        <DemoBadge className={scope === "admin" ? "bg-white/10 text-slate-200" : "border border-line bg-white text-ink-soft"} />
        {switcher}
      </header>
      <div className="m-auto w-full max-w-md p-4 pb-12">
        <div className={`overflow-hidden rounded-2xl ${look.card}`}>
          <div className={`flex items-center gap-3.5 px-6 py-6 text-white ${look.head}`}>
            <TruckLogo className="size-12" />
            <div>
              <p className="text-2xl font-extrabold tracking-tight">{look.name}</p>
              <p className="pt-0.5 text-sm text-blue-100">{look.line}</p>
            </div>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
