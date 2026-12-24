import { WASTE_TYPES } from "@/domain/catalog";
import type { Account } from "@/domain/accounts";
import type { Db } from "@/server/db";
import { pageContext } from "@/server/page";
import { findVehicle, listLoadingSites } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { Facts, Page, Section } from "@/ui/parts";

const APPROVAL_LABELS: Record<Account["approval"], string> = { PENDING: "승인 대기", APPROVED: "승인됨", REJECTED: "반려됨" };

export default async function Me() {
  const { account, db } = await pageContext("service");
  return <Page title="내 정보">{account.role === "driver" ? <DriverInfo db={db} account={account} /> : <ShipperInfo db={db} account={account} />}</Page>;
}

async function ShipperInfo({ db, account }: { db: Db; account: Account }) {
  const sites = await listLoadingSites(db, account.orgId);
  return (
    <>
      <Facts items={[["업체", account.orgName]]} />
      <Section title="상차 현장" count={sites.length}>
        <Facts items={sites.map((s) => [s.name, `${s.zone}권역`])} />
      </Section>
    </>
  );
}

async function DriverInfo({ db, account }: { db: Db; account: Account }) {
  const vehicle = (await findVehicle(db, account.id))!;
  return (
    <>
      <Facts
        items={[
          ["이름", account.name],
          ["소속", account.orgName ?? "개인"],
          ["승인", APPROVAL_LABELS[account.approval]],
        ]}
      />
      <Section title="차량">
        <Facts
          items={[
            ["차량", `${vehicle.id} · ${vehicle.tonnage}톤`],
            ["폐기물", vehicle.wasteTypes.map((w) => WASTE_TYPES[w]).join(", ")],
            ["활동 권역", vehicle.zones.map((z) => `${z}권역`).join(", ")],
          ]}
        />
      </Section>
      <Section title="휴무">
        <p>{vehicle.onBreak ? "휴무 중입니다. 새 제안을 받지 않습니다." : "새 제안을 받고 있습니다."}</p>
        <p className="text-sm text-stone-600">이미 받은 제안과 확정된 배차는 휴무로 바꿔도 그대로입니다.</p>
        {account.approval === "APPROVED" && (
          <CommandButton role="driver" action={vehicle.onBreak ? "vehicle.endBreak" : "vehicle.startBreak"} input={{}}>
            {vehicle.onBreak ? "휴무 해제" : "휴무 시작"}
          </CommandButton>
        )}
      </Section>
    </>
  );
}
