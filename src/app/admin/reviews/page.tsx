import { DispatchActions } from "@/features/dispatch-actions";
import { jobTitle } from "@/features/job";
import { orderPath } from "@/features/order-path";
import { Reports, causeOf } from "@/features/reports";
import { allowedActions } from "@/server/commands/transition";
import { pageContext } from "@/server/page";
import { listDispatches, listReports } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Card, CardHead, CardList, Facts, Page, Section, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";

export default async function AdminReviews() {
  const { actor, db } = await pageContext("admin");
  const dispatches = (await listDispatches(db, actor)).filter((d) => d.status === "NEEDS_REVIEW");
  const reports = await listReports(db, actor);
  const actions = await Promise.all(dispatches.map((d) => allowedActions(db, actor, "dispatch", d.id)));
  return (
    <Page role="admin" title="검수">
      <Section title="확인 필요" count={dispatches.length}>
        <CardList empty="확인할 완료 보고가 없습니다.">
          {dispatches.map((d, i) => (
            <Card key={d.id}>
              <CardHead title={d.driver}>
                <StatusBadge entity="dispatch" status={d.status} />
              </CardHead>
              <Facts
                items={[
                  ["사유", causeOf(d) ?? "위치 또는 증빙 이상"],
                  ["운행", jobTitle(d)],
                  ["차량", d.vehicle],
                  ["배출자", d.shipper],
                  ["하차지", d.unloading],
                ]}
              />
              <Reports reports={reports.filter((r) => r.dispatchId === d.id)} />
              <DispatchActions id={d.id} role="admin" actions={actions[i]!} />
              <PaneLink className={LINK} href={orderPath("admin", d.orderId)}>
                주문 {d.orderId}번 보기
              </PaneLink>
            </Card>
          ))}
        </CardList>
      </Section>
    </Page>
  );
}
