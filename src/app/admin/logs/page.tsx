import { History } from "@/features/history";
import { pageContext } from "@/server/page";
import { listActivity } from "@/server/queries";
import { FilterLinks } from "@/ui/filter-links";
import { PaneLink } from "@/ui/pane";
import { Page } from "@/ui/parts";
import { LINK } from "@/ui/styles";

const PAGE_SIZE = 50;

const KINDS: Record<string, { label: string; entities: string[] }> = {
  order: { label: "주문", entities: ["order"] },
  offer: { label: "제안", entities: ["offer"] },
  dispatch: { label: "배차", entities: ["dispatch"] },
  settlement: { label: "정산", entities: ["settlement"] },
  profile: { label: "회원·계좌·차량", entities: ["member", "account", "vehicle"] },
};

export default async function AdminLogs({ searchParams }: { searchParams: Promise<{ kind?: string | string[]; before?: string | string[] }> }) {
  const { actor, db } = await pageContext("admin");
  const query = await searchParams;
  const kind = typeof query.kind === "string" && Object.hasOwn(KINDS, query.kind) ? query.kind : null;
  const before = typeof query.before === "string" && /^[1-9]\d{0,14}$/.test(query.before) ? Number(query.before) : null;
  const found = await listActivity(db, actor, PAGE_SIZE + 1, { entities: kind ? KINDS[kind]!.entities : undefined, before });
  const entries = found.slice(0, PAGE_SIZE);
  const base = kind ? `/admin/logs?kind=${kind}` : "/admin/logs";
  return (
    <Page role="admin" title="활동 기록">
      <FilterLinks
        label="종류 필터"
        current={kind}
        options={[null, ...Object.keys(KINDS)].map((k) => ({ value: k, label: k ? KINDS[k]!.label : "전체", href: k ? `/admin/logs?kind=${k}` : "/admin/logs" }))}
      />
      {kind === null && <p className="text-ink-soft">정원이 차거나 모집이 끝나 마감된 제안은 &lsquo;제안&rsquo;을 골랐을 때만 보입니다.</p>}
      <History title={before ? "이전 기록" : "최근 기록"} entries={entries} links />
      <div className="flex gap-6">
        {found.length > PAGE_SIZE && (
          <PaneLink className={LINK} href={`${base}${kind ? "&" : "?"}before=${entries.at(-1)!.id}`}>
            이전 기록 보기
          </PaneLink>
        )}
        {before && (
          <PaneLink className={LINK} href={base}>
            최근 기록으로
          </PaneLink>
        )}
      </div>
    </Page>
  );
}
