import { describe } from "@/domain/activity";
import { formatTime } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import type { HistoryEntry } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Section } from "@/ui/parts";

/** links를 켜면 기록마다 관리자용 주문 화면으로 가는 링크를 붙인다. */
export function History({ title = "진행 기록", entries, links = false }: { title?: string; entries: HistoryEntry[]; links?: boolean }) {
  return (
    <Section title={title}>
      {entries.length === 0 && <p className="text-stone-600">아직 기록이 없습니다.</p>}
      <ol className="space-y-2">
        {entries.map(({ id, orderId, action, to, actor, target, reason, at }) => (
          <li key={id} className="grid grid-cols-[6.5rem_1fr] gap-x-3 border-b border-stone-200 pb-2">
            <time className="text-stone-600" dateTime={at.toISOString()}>
              {formatTime(at)}
            </time>
            <span>
              {describe(action, to)}
              {target && ` · ${target}`}
              <span className="block text-sm text-stone-600">
                {actor ?? "자동 처리"}
                {reason && ` · ${reasonLabel(action, reason)}`}
                {links && orderId && (
                  <>
                    {" · "}
                    <PaneLink className="underline underline-offset-4 hover:text-emerald-800" href={`/admin/orders/${orderId}`}>
                      주문 {orderId}번
                    </PaneLink>
                  </>
                )}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </Section>
  );
}
