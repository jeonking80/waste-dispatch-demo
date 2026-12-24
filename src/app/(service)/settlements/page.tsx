import { won } from "@/domain/format";
import { SettlementBanner, SettlementCard } from "@/features/settlement-card";
import { pageContext } from "@/server/page";
import { listSettlements } from "@/server/queries";
import { CardList, Notice, Page, Section } from "@/ui/parts";

export default async function Settlements() {
  const { account, actor, db } = await pageContext("service");
  const settlements = await listSettlements(db, actor);
  const open = settlements.filter((s) => s.status !== "COMPLETED");
  const done = settlements.filter((s) => s.status === "COMPLETED").reverse();
  const left = open.reduce((sum, s) => sum + s.total - s.paid, 0);
  const shipper = account.role === "shipper";
  return (
    <Page role={account.role} title={shipper ? "지급할 정산" : "받을 정산"}>
      <SettlementBanner
        title={`${account.orgName && shipper ? account.orgName : account.name} 정산 현황`}
        items={[
          [shipper ? "지급할 금액 합계" : "받을 금액 합계", won(left)],
          ["진행 중", `${open.length}건`],
          ["완료", `${done.length}건`],
        ]}
      />
      {!shipper && account.orgName && <Notice tone="info">운송료는 소속 업체 {account.orgName}에서 받습니다. 본인이 직접 받는 정산만 여기에 표시됩니다.</Notice>}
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
