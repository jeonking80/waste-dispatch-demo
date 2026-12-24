import { won } from "@/domain/format";
import { jobTitle } from "@/features/job";
import { SettlementCard } from "@/features/settlement-card";
import { pageContext } from "@/server/page";
import { listDispatches, listSettlements } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { Card, CardList, Facts, Page, Section } from "@/ui/parts";

export default async function AdminSettlements() {
  const { actor, db } = await pageContext("admin");
  const ready = (await listDispatches(db, actor)).filter((d) => d.status === "VERIFIED");
  const settlements = await listSettlements(db, actor);
  return (
    <Page title="정산">
      <Section title="확정할 배차" count={ready.length}>
        <CardList empty="정산을 확정할 배차가 없습니다.">
          {ready.map((d) => (
            <Card key={d.id}>
              <Facts
                items={[
                  ["운행", jobTitle(d)],
                  ["기사", `${d.driver} · ${d.vehicle}`],
                  ["내는 곳", d.shipper],
                  ["받는 곳", d.payee],
                  ["운송료", won(d.fare)],
                ]}
              />
              <CommandButton role="admin" action="dispatch.settle" input={{ id: d.id }}>
                정산 확정
              </CommandButton>
            </Card>
          ))}
        </CardList>
      </Section>
      <Section title="지급·수령 현황" count={settlements.length}>
        <CardList empty="확정한 정산이 없습니다.">
          {settlements.map((s) => (
            <SettlementCard key={s.id} settlement={s} role="admin" />
          ))}
        </CardList>
      </Section>
    </Page>
  );
}
