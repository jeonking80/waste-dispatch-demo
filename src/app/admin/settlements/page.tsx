import { won } from "@/domain/format";
import { jobTitle } from "@/features/job";
import { SettlementActions } from "@/features/settlement-actions";
import { SettlementCard } from "@/features/settlement-card";
import { allowedActions } from "@/server/commands/transition";
import { pageContext } from "@/server/page";
import { listDispatches, listPayments, listSettlements, type SettlementSummary } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { Card, CardHead, CardList, Facts, Page, Section } from "@/ui/parts";

export default async function AdminSettlements() {
  const { actor, db } = await pageContext("admin");
  const ready = (await listDispatches(db, actor)).filter((d) => d.status === "VERIFIED");
  const settlements = await listSettlements(db, actor);
  const done = settlements.filter((s) => s.status === "COMPLETED").reverse();
  const open = await Promise.all(
    settlements
      .filter((s) => s.status !== "COMPLETED")
      .map(async (s) => ({ s, actions: await allowedActions(db, actor, "settlement", s.id), payments: s.disputedBy ? await listPayments(db, s.id) : [] })),
  );
  const cards = (wanted: (s: SettlementSummary) => boolean) =>
    open
      .filter(({ s }) => wanted(s))
      .map(({ s, actions, payments }) => (
        <SettlementCard key={s.id} settlement={s} role="admin">
          <SettlementActions settlement={s} payments={payments} role="admin" actions={actions} />
        </SettlementCard>
      ));
  const disputed = cards((s) => s.disputedBy !== null);
  const running = cards((s) => s.disputedBy === null);
  return (
    <Page role="admin" title="정산">
      <Section title="처리할 이의" count={disputed.length}>
        <CardList empty="처리할 이의가 없습니다.">{disputed}</CardList>
      </Section>
      <Section title="확정할 배차" count={ready.length}>
        <CardList empty="정산을 확정할 배차가 없습니다.">
          {ready.map((d) => (
            <Card key={d.id}>
              <CardHead title={`주문 ${d.orderId}번`}>
                <span className="text-lg font-extrabold text-brand tabular-nums">{won(d.fare)}</span>
              </CardHead>
              <Facts
                items={[
                  ["운행", jobTitle(d)],
                  ["기사", `${d.driver} · ${d.vehicle}`],
                  ["내는 곳", d.shipper],
                  ["받는 곳", d.payee],
                ]}
              />
              <CommandButton role="admin" action="dispatch.settle" input={{ id: d.id }}>
                정산 확정
              </CommandButton>
            </Card>
          ))}
        </CardList>
      </Section>
      <Section title="지급·수령 현황" count={running.length}>
        <CardList empty="진행 중인 정산이 없습니다.">{running}</CardList>
      </Section>
      <Section title="정산 완료" count={done.length}>
        <CardList empty="완료된 정산이 없습니다.">
          {done.map((s) => (
            <SettlementCard key={s.id} settlement={s} role="admin" />
          ))}
        </CardList>
      </Section>
    </Page>
  );
}
