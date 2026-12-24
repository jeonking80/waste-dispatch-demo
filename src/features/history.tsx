import { formatTime } from "@/domain/format";
import { reasonsFor } from "@/domain/reasons";
import { STATUS_LABELS } from "@/domain/status";
import { ruleOf } from "@/domain/transitions";
import type { HistoryEntry } from "@/server/queries";
import { Section } from "@/ui/parts";

export function History({ entries }: { entries: HistoryEntry[] }) {
  return (
    <Section title="진행 기록">
      <ol className="space-y-2">
        {entries.map(({ id, action, to, actor, reason, at }) => {
          const { label, entity } = ruleOf(action);
          const status = to && (STATUS_LABELS[entity] as Record<string, string>)[to];
          return (
            <li key={id} className="grid grid-cols-[6.5rem_1fr] gap-x-3 border-b border-stone-200 pb-2">
              <time className="text-stone-600" dateTime={at.toISOString()}>
                {formatTime(at)}
              </time>
              <span>
                {label}
                {status && status !== label && ` → ${status}`}
                <span className="block text-sm text-stone-600">
                  {actor ?? "자동 처리"}
                  {reason && ` · ${reasonsFor(action)[reason]}`}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
