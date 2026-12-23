import { notFound } from "next/navigation";
import { connection } from "next/server";
import { panePrefix } from "@/domain/pane";
import { isDemoMode } from "@/server/config";

const FRAMES = [
  { pane: "1", title: "배출자", path: "/login" },
  { pane: "2", title: "기사", path: "/login" },
  { pane: "3", title: "관리자", path: "/admin/login" },
] as const;

export default async function DemoBoard() {
  await connection();
  if (!isDemoMode()) notFound();
  return (
    <main className="grid gap-3 p-3 lg:grid-cols-[1fr_360px_1fr]">
      {FRAMES.map(({ pane, title, path }) => (
        <section key={pane}>
          <div className="flex items-baseline justify-between pb-1 text-sm">
            <h2 className="font-semibold">{title}</h2>
            {/* 칸이 보이지 않는 미리보기 환경에서도 쓸 수 있게 한다. */}
            <a className="py-1 underline" href={panePrefix(pane) + path} target="_blank">
              새 창으로 열기
            </a>
          </div>
          <iframe className="h-[80dvh] w-full rounded-md border border-stone-300 bg-white" title={title} src={panePrefix(pane) + path} />
        </section>
      ))}
    </main>
  );
}
