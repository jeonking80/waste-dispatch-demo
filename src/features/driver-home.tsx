import { ZONES } from "@/domain/catalog";
import type { Account } from "@/domain/accounts";
import { actorOf } from "@/domain/accounts";
import { now } from "@/server/clock";
import type { Db } from "@/server/db";
import { listDispatches, listOffers } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { ConfirmCommand } from "@/ui/confirm-command";
import { FilterLinks } from "@/ui/filter-links";
import { Card, CardList, Page, Section, StatusBadge } from "@/ui/parts";
import { DispatchCard } from "./dispatch-card";
import { JobFacts, jobTitle } from "./job";

const ACTIVE = ["CONFIRMED", "IN_PROGRESS", "REWORK"];

export async function DriverHome({ db, account, zone }: { db: Db; account: Account; zone: number | null }) {
  // 시작 시각이 지난 제안은 수락할 수 없으므로 보여 주지 않는다.
  const upcoming = (await listOffers(db, account.id)).filter((o) => o.startsAt > now());
  const offers = upcoming.filter((o) => o.status === "PENDING");
  // 같은 주문의 제안을 다시 받았으면 마감된 이전 제안은 보여 주지 않는다.
  const closed = upcoming.filter((o) => o.status === "CLOSED" && !upcoming.some((later) => later.orderId === o.orderId && later.id > o.id));
  const shown = offers.filter((o) => zone === null || o.zone === zone);
  const active = (await listDispatches(db, actorOf(account))).filter((d) => ACTIVE.includes(d.status));

  return (
    <Page title="홈">
      {account.approval !== "APPROVED" && (
        <p className="rounded-md bg-amber-100 p-4 text-amber-950">관리자의 승인을 기다리고 있습니다. 승인되면 제안을 받을 수 있습니다.</p>
      )}
      <Section title="받은 제안" count={shown.length}>
        <FilterLinks
          label="권역 필터"
          current={zone}
          options={[null, ...ZONES].map((z) => ({ value: z, label: z ? `${z}권역` : "전체", href: z ? `/?zone=${z}` : "/" }))}
        />
        <CardList empty={offers.length ? "이 권역의 제안이 없습니다." : "받은 제안이 없습니다. 새 제안이 오면 바로 표시됩니다."}>
          {shown.map((offer) => (
            <Card key={offer.id}>
              <h3 className="font-semibold">{jobTitle(offer)}</h3>
              <JobFacts job={offer} />
              <CommandButton role="driver" action="offer.accept" input={{ id: offer.id }}>
                수락
              </CommandButton>
              <DeclineOffer id={offer.id} />
            </Card>
          ))}
        </CardList>
      </Section>

      {closed.length > 0 && (
        <Section title="마감된 제안" count={closed.length}>
          <ul className="space-y-2">
            {closed.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3">
                <span>
                  {jobTitle(o)} · {o.loading}
                </span>
                <StatusBadge entity="offer" status={o.status} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="오늘·예정 운행" count={active.length}>
        <CardList empty="예정된 운행이 없습니다.">
          {active.map((d) => (
            <DispatchCard key={d.id} dispatch={d} />
          ))}
        </CardList>
      </Section>
    </Page>
  );
}

export const DeclineOffer = ({ id }: { id: number }) => (
  <ConfirmCommand role="driver" action="offer.decline" input={{ id }} label="거절" note="거절하면 이 주문에 다시 빈자리가 생겨도 자동으로 제안받지 않습니다." />
);
