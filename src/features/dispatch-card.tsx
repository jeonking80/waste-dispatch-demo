import type { DispatchSummary } from "@/server/queries";
import { NextIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Card, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { JobChips, SlotPill, Unloading, DayPill, byDay, monthText } from "./job";

/** 기사가 맡은 배차. 날짜마다 카드 하나에 모은다. */
export function DispatchDays({ dispatches }: { dispatches: DispatchSummary[] }) {
  return byDay(dispatches).map(([day, runs]) => (
    <Card key={day}>
      <div className="flex items-center justify-between">
        <DayPill at={runs[0]!.startsAt} />
        <span className="text-sm font-semibold text-ink-soft tabular-nums">
          {monthText(runs[0]!.startsAt)} · {runs.length}건
        </span>
      </div>
      <ul className="divide-y divide-line">
        {runs.map((d) => (
          <li key={d.id} className="space-y-2 pt-3 pb-1 not-first:mt-1">
            <div className="flex items-center justify-between gap-3">
              <SlotPill slot={d.slot} />
              <StatusBadge entity="dispatch" status={d.status} />
            </div>
            <h3 className="text-lg leading-snug font-bold">{d.loading}</h3>
            <Unloading job={d} />
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <JobChips job={d} zone={false} />
              <PaneLink className={LINK} href={`/orders/${d.orderId}`}>
                작업 내용 보기
                <NextIcon className="size-4" />
              </PaneLink>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  ));
}
