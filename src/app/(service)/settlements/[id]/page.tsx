import { notFound } from "next/navigation";
import { won } from "@/domain/format";
import { jobTitle } from "@/features/job";
import { allowedActions } from "@/server/commands/transition";
import { pageContext, pageId } from "@/server/page";
import { listPayments, listSettlements } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { PaneLink } from "@/ui/pane";
import { Card, CardList, Facts, Page, Section, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";

export default async function Settlement({ params }: { params: Promise<{ id: string }> }) {
  const { account, actor, db } = await pageContext("service");
  const id = await pageId(params);
  const s = (await listSettlements(db, actor, id))[0] ?? notFound();
  const payments = await listPayments(db, id);
  const actions = await allowedActions(db, actor, "settlement", id);
  const remaining = s.total - s.paid;
  return (
    <Page title={`정산 ${id}번`} aside={<StatusBadge entity="settlement" status={s.status} />}>
      <Facts
        items={[
          ["정산 금액", won(s.total)],
          ["지급한 금액", won(s.paid)],
          ["남은 금액", won(remaining)],
          ["지급 예정일", s.dueOn],
          ["내는 곳", s.payer],
          ["받는 곳", s.payee],
          ["운행", `${jobTitle(s)} · ${s.driver}`],
        ]}
      />
      {actions.includes("settlement.pay") && (
        <CommandButton role={account.role} action="settlement.pay" input={{ id, amount: remaining }}>
          {won(remaining)} 지급 입력
        </CommandButton>
      )}
      {actions.includes("settlement.receive") && (
        <CommandButton role={account.role} action="settlement.receive" input={{ id }}>
          수령 확인
        </CommandButton>
      )}
      <Section title="지급 기록" count={payments.length}>
        <CardList empty="아직 지급한 기록이 없습니다.">
          {payments.map((p) => (
            <Card key={p.id}>
              <Facts items={[["금액", won(p.amount)], ["지급일", p.paidOn], ["계좌", p.account]]} />
            </Card>
          ))}
        </CardList>
      </Section>
      <PaneLink className={LINK} href={`/orders/${s.orderId}`}>
        주문 {s.orderId}번 보기
      </PaneLink>
    </Page>
  );
}
