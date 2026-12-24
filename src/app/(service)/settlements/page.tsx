import { SettlementCard } from "@/features/settlement-card";
import { pageContext } from "@/server/page";
import { listSettlements } from "@/server/queries";
import { CardList, Page, Section } from "@/ui/parts";

export default async function Settlements() {
  const { account, actor, db } = await pageContext("service");
  const settlements = await listSettlements(db, actor);
  const open = settlements.filter((s) => s.status !== "COMPLETED");
  const done = settlements.filter((s) => s.status === "COMPLETED").reverse();
  return (
    <Page title={account.role === "shipper" ? "지급할 정산" : "받을 정산"}>
      {account.role === "driver" && account.orgName && <p>운송료는 소속 업체 {account.orgName}에서 받습니다. 본인이 직접 받는 정산만 여기에 표시됩니다.</p>}
      <Section title="미정산" count={open.length}>
        <CardList empty="미정산 건이 없습니다.">
          {open.map((s) => (
            <SettlementCard key={s.id} settlement={s} role={account.role} />
          ))}
        </CardList>
      </Section>
      <Section title="정산 완료" count={done.length}>
        <CardList empty="완료된 정산이 없습니다.">
          {done.map((s) => (
            <SettlementCard key={s.id} settlement={s} role={account.role} />
          ))}
        </CardList>
      </Section>
    </Page>
  );
}
