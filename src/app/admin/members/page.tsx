import { WASTE_TYPES } from "@/domain/catalog";
import { pageContext } from "@/server/page";
import { listAccountReviews, listApplicants, listOrgAccounts } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { ConfirmCommand } from "@/ui/confirm-command";
import { Card, CardList, Facts, Page, Section } from "@/ui/parts";

const BUTTONS = "flex flex-col gap-2 @lg:flex-row @lg:flex-wrap";

export default async function AdminMembers() {
  const { db } = await pageContext("admin");
  const applicants = await listApplicants(db);
  const reviews = await listAccountReviews(db);
  const orgs = await listOrgAccounts(db);
  return (
    <Page role="admin" title="회원">
      <Section title="회원 심사" count={applicants.length}>
        <CardList empty="심사할 회원이 없습니다.">
          {applicants.map((a) => (
            <Card key={a.driverId}>
              <h3 className="text-lg font-bold">{a.driver}</h3>
              <Facts
                items={[
                  ["소속", a.org ?? "개인"],
                  ["차량", `${a.id} · ${a.tonnage}톤`],
                  ["폐기물", a.wasteTypes.map((w) => WASTE_TYPES[w]).join(", ")],
                  ["활동 권역", a.zones.map((z) => `${z}권역`).join(", ")],
                ]}
              />
              <div className={BUTTONS}>
                <CommandButton role="admin" action="member.approve" input={{ id: a.driverId }}>
                  회원 승인
                </CommandButton>
                <ConfirmCommand role="admin" action="member.reject" input={{ id: a.driverId }} label="회원 반려" note="되돌릴 수 없습니다. 이 기사는 제안을 받지 못합니다." />
              </div>
            </Card>
          ))}
        </CardList>
      </Section>
      <Section title="계좌 변경 심사" count={reviews.length}>
        <CardList empty="심사할 계좌 변경이 없습니다.">
          {reviews.map((a) => (
            <Card key={a.reviewId}>
              <h3 className="text-lg font-bold">{a.payee}</h3>
              <Facts items={[["지금 계좌", a.current], ["바꿀 계좌", a.review]]} />
              <div className={BUTTONS}>
                <CommandButton role="admin" action="account.approve" input={{ id: a.reviewId }}>
                  계좌 승인
                </CommandButton>
                <ConfirmCommand role="admin" action="account.reject" input={{ id: a.reviewId }} label="계좌 반려" note="기존 계좌를 계속 씁니다. 기사는 다시 요청할 수 있습니다." />
              </div>
            </Card>
          ))}
        </CardList>
      </Section>
      <Section title="소속 업체 계좌" count={orgs.length}>
        <CardList empty="운반업체가 없습니다.">
          {orgs.map((a) => (
            <Card key={a.payeeId}>
              <h3 className="text-lg font-bold">{a.payee}</h3>
              <Facts items={[["지금 계좌", a.current]]} />
              <ConfirmCommand
                role="admin"
                action="account.changeForOrg"
                input={{ orgId: a.payeeId }}
                label="계좌 변경 대행"
                note="업체를 대신해 새 가상 계좌로 바로 바꿉니다. 잔액이 남은 정산에 '계좌 변경됨'이 표시됩니다."
              />
            </Card>
          ))}
        </CardList>
      </Section>
    </Page>
  );
}
