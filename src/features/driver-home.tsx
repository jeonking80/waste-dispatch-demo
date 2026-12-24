import { ZONES } from "@/domain/catalog";
import type { Account } from "@/domain/accounts";
import { actorOf } from "@/domain/accounts";
import { now } from "@/server/clock";
import type { Db } from "@/server/db";
import { listDispatches, listOffers } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { PaneLink } from "@/ui/pane";
import { Card, CardList, Page, Section } from "@/ui/parts";
import { DispatchCard } from "./dispatch-card";
import { JobFacts, jobTitle } from "./job";

const ACTIVE = ["CONFIRMED", "IN_PROGRESS", "REWORK"];

export async function DriverHome({ db, account, zone }: { db: Db; account: Account; zone: number | null }) {
  // 시작 시각이 지난 제안은 수락할 수 없으므로 보여 주지 않는다.
  const offers = (await listOffers(db, account.id)).filter((o) => o.status === "PENDING" && o.startsAt > now());
  const shown = offers.filter((o) => zone === null || o.zone === zone);
  const active = (await listDispatches(db, actorOf(account))).filter((d) => ACTIVE.includes(d.status));

  return (
    <Page title="홈">
      {account.approval !== "APPROVED" && (
        <p className="rounded-md bg-amber-100 p-4 text-amber-950">관리자의 승인을 기다리고 있습니다. 승인되면 제안을 받을 수 있습니다.</p>
      )}
      <Section title="받은 제안" count={shown.length}>
        <ul className="flex flex-wrap gap-2" aria-label="권역 필터">
          {[null, ...ZONES].map((z) => (
            <li key={z}>
              <PaneLink
                className={`flex min-h-11 items-center rounded-md border px-3 ${z === zone ? "border-emerald-800 bg-emerald-800 text-white" : "border-stone-300 bg-white"}`}
                href={z ? `/?zone=${z}` : "/"}
                aria-current={z === zone}
              >
                {z ? `${z}권역` : "전체"}
              </PaneLink>
            </li>
          ))}
        </ul>
        <CardList empty={offers.length ? "이 권역의 제안이 없습니다." : "받은 제안이 없습니다. 새 제안이 오면 바로 표시됩니다."}>
          {shown.map((offer) => (
            <Card key={offer.id}>
              <h3 className="font-semibold">{jobTitle(offer)}</h3>
              <JobFacts job={offer} />
              <CommandButton role="driver" action="offer.accept" input={{ id: offer.id }}>
                수락
              </CommandButton>
            </Card>
          ))}
        </CardList>
      </Section>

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
