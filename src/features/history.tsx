import { describe } from "@/domain/activity";
import { formatTime } from "@/domain/format";
import { reasonLabel } from "@/domain/reasons";
import type { HistoryEntry } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Section } from "@/ui/parts";

/** links를 켜면 기록마다 관리자용 주문 화면으로 가는 링크를 붙인다. */
export function History({ title = "진행 기록", entries, links = false }: { title?: string; entries: HistoryEntry[]; links?: boolean }) {
  return (
    <Section title={title} panel>
      {entries.length === 0 && <p className="text-ink-soft">아직 기록이 없습니다.</p>}
      <ol>
        {entries.map(({ id, orderId, action, to, actor, target, reason, at }) => (
          <li key={id} className="group relative flex gap-3 pb-4 last:pb-0">
            <span className="absolute top-3 bottom-0 left-[0.3125rem] w-0.5 -translate-x-1/2 bg-line group-last:hidden" aria-hidden="true" />
            <span className="relative mt-[0.4375rem] size-2.5 shrink-0 rounded-full bg-brand ring-4 ring-blue-50" aria-hidden="true" />
            <div className="min-w-0 flex-1 @2xl:flex @2xl:items-baseline @2xl:gap-4">
              <p className="font-semibold @2xl:flex-1">
                {describe(action, to)}
                {target && ` · ${target}`}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-sm text-ink-soft">
                <span className="rounded-md bg-waste px-1.5 py-px font-semibold">{actor ?? "자동 처리"}</span>
                {reason && <span>{reasonLabel(action, reason)}</span>}
                {links && orderId && (
                  <PaneLink className="py-0.5 font-semibold text-brand hover:underline" href={`/admin/orders/${orderId}`}>
                    주문 {orderId}번
                  </PaneLink>
                )}
                <time className="tabular-nums" dateTime={at.toISOString()}>
                  {formatTime(at)}
                </time>
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
