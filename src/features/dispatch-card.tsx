import type { DispatchSummary } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { JobFacts, jobTitle } from "./job";

/** 기사 화면의 배차 1건 */
export function DispatchCard({ dispatch }: { dispatch: DispatchSummary }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{jobTitle(dispatch)}</h3>
        <StatusBadge entity="dispatch" status={dispatch.status} />
      </div>
      <JobFacts job={dispatch} />
      <PaneLink className={LINK} href={`/orders/${dispatch.orderId}`}>
        작업 내용 보기
      </PaneLink>
    </Card>
  );
}
