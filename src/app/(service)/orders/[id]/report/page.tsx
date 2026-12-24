import { notFound } from "next/navigation";
import { jobTitle } from "@/features/job";
import { causeOf } from "@/features/reports";
import { ReportForm } from "@/features/report-form";
import { allowedActions } from "@/server/commands/transition";
import { pageContext, pageId } from "@/server/page";
import { listDispatches } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Facts, Page } from "@/ui/parts";
import { CARD, LINK } from "@/ui/styles";

export default async function Report({ params }: { params: Promise<{ id: string }> }) {
  const { account, actor, db } = await pageContext("service");
  const orderId = await pageId(params);
  if (account.role !== "driver") notFound();
  const dispatch = (await listDispatches(db, actor, orderId)).at(-1) ?? notFound();
  const open = (await allowedActions(db, actor, "dispatch", dispatch.id)).includes("dispatch.report");
  const cause = causeOf(dispatch);
  return (
    <Page role="driver" title="완료 보고">
      <div className={CARD}>
        <Facts items={[["운행", jobTitle(dispatch)], ["하차지", dispatch.unloading], ...(cause ? ([["사유", cause]] as [string, string][]) : [])]} />
      </div>
      {open ? (
        <ReportForm dispatchId={dispatch.id} orderId={orderId} />
      ) : (
        <div>
          <p>지금은 완료 보고를 할 수 없습니다.</p>
          <PaneLink className={LINK} href={`/orders/${orderId}`}>
            작업 내용 보기
          </PaneLink>
        </div>
      )}
    </Page>
  );
}
