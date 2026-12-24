import { WASTE_TYPES } from "@/domain/catalog";
import type { Account } from "@/domain/accounts";
import type { Db } from "@/server/db";
import { pageContext } from "@/server/page";
import { findDriverAccount, findVehicle, listLoadingSites } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { ConfirmCommand } from "@/ui/confirm-command";
import { BuildingIcon, UserIcon } from "@/ui/icons";
import { Chip, Facts, Page, Section } from "@/ui/parts";
import { CARD } from "@/ui/styles";

const APPROVAL_LABELS: Record<Account["approval"], string> = { PENDING: "승인 대기", APPROVED: "승인됨", REJECTED: "반려됨" };

export default async function Me() {
  const { account, db } = await pageContext("service");
  return <Page role={account.role} title="내 정보">{account.role === "driver" ? <DriverInfo db={db} account={account} /> : <ShipperInfo db={db} account={account} />}</Page>;
}

const Profile = ({ icon, name, note, children }: { icon: React.ReactNode; name: string | null; note: string; children?: React.ReactNode }) => (
  <div className={`${CARD} flex items-center gap-4`}>
    <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-tile-notice text-navy">{icon}</span>
    <div className="min-w-0 flex-1">
      <p className="text-xl font-extrabold">{name}</p>
      <p className="text-ink-soft">{note}</p>
    </div>
    {children}
  </div>
);

async function ShipperInfo({ db, account }: { db: Db; account: Account }) {
  const sites = await listLoadingSites(db, account.orgId);
  return (
    <>
      <Profile icon={<BuildingIcon className="size-7" />} name={account.orgName} note="배출자" />
      <Section title="상차 현장" count={sites.length} panel>
        <Facts items={sites.map((s) => [s.name, `${s.zone}권역`])} />
      </Section>
    </>
  );
}

async function DriverInfo({ db, account }: { db: Db; account: Account }) {
  const vehicle = (await findVehicle(db, account.id))!;
  const payout = await findDriverAccount(db, account.id);
  return (
    <>
      <Profile icon={<UserIcon className="size-7" />} name={account.name} note={account.orgName ? `${account.orgName} 소속` : "개인"}>
        <Chip tone={account.approval === "APPROVED" ? "bg-done text-done-ink" : "bg-attention text-attention-ink"}>{APPROVAL_LABELS[account.approval]}</Chip>
      </Profile>
      <Section title="차량" panel>
        <Facts
          items={[
            ["차량", `${vehicle.id} · ${vehicle.tonnage}톤`],
            ["폐기물", vehicle.wasteTypes.map((w) => WASTE_TYPES[w]).join(", ")],
            ["활동 권역", vehicle.zones.map((z) => `${z}권역`).join(", ")],
          ]}
        />
      </Section>
      <Section title="휴무" panel>
        <p>{vehicle.onBreak ? "휴무 중입니다. 새 제안을 받지 않습니다." : "새 제안을 받고 있습니다."}</p>
        <p className="text-sm text-ink-soft">이미 받은 제안과 확정된 배차는 휴무로 바꿔도 그대로입니다.</p>
        {account.approval === "APPROVED" && (
          <CommandButton role="driver" action={vehicle.onBreak ? "vehicle.endBreak" : "vehicle.startBreak"} input={{}}>
            {vehicle.onBreak ? "휴무 해제" : "휴무 시작"}
          </CommandButton>
        )}
      </Section>
      <Section title="수령 계좌" panel>
        {account.orgName ? (
          <p>운송료는 소속 업체 {account.orgName}에서 받습니다. 계좌를 바꾸려면 업체가 관리자에게 요청합니다.</p>
        ) : (
          <>
            <Facts items={[["지금 계좌", payout.current], ...(payout.review ? ([["심사 중", payout.review]] as [string, string][]) : [])]} />
            {payout.review && <p>승인될 때까지는 지금 계좌로 지급됩니다.</p>}
            {account.approval === "APPROVED" && !payout.review && (
              <ConfirmCommand role="driver" action="account.request" input={{}} label="계좌 변경 요청" note="새 가상 계좌로 바꾸도록 요청합니다. 관리자가 승인할 때까지는 지금 계좌로 지급됩니다." />
            )}
          </>
        )}
      </Section>
    </>
  );
}
