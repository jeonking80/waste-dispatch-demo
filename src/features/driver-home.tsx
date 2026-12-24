import type { Account } from "@/domain/accounts";
import { actorOf } from "@/domain/accounts";
import { ZONES } from "@/domain/catalog";
import { won } from "@/domain/format";
import { kstDate } from "@/domain/schedule";
import { now } from "@/server/clock";
import type { Db } from "@/server/db";
import { countUnread, findVehicle, listDispatches, listOffers, listSettlements, type OfferSummary } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { ConfirmCommand } from "@/ui/confirm-command";
import { FilterLinks } from "@/ui/filter-links";
import { BellIcon, CalculatorIcon, ClipboardIcon, NextIcon, PauseIcon, TruckIcon, UserIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Card, CardList, Empty, Notice, Section, StatusBadge } from "@/ui/parts";
import { CARD } from "@/ui/styles";
import { DispatchDays } from "./dispatch-card";
import { Fare, JobChips, Route, When, jobTitle } from "./job";

const ACTIVE = ["CONFIRMED", "IN_PROGRESS", "REWORK"];

export async function DriverHome({ db, account, zone }: { db: Db; account: Account; zone: number | null }) {
  const actor = actorOf(account);
  // 시작 시각이 지난 제안은 수락할 수 없으므로 보여 주지 않는다.
  const upcoming = (await listOffers(db, account.id)).filter((o) => o.startsAt > now());
  const offers = upcoming.filter((o) => o.status === "PENDING");
  // 같은 주문의 제안을 다시 받았으면 마감된 이전 제안은 보여 주지 않는다.
  const closed = upcoming.filter((o) => o.status === "CLOSED" && !upcoming.some((later) => later.orderId === o.orderId && later.id > o.id));
  const shown = offers.filter((o) => zone === null || o.zone === zone);
  const active = (await listDispatches(db, actor)).filter((d) => ACTIVE.includes(d.status));
  const receivable = (await listSettlements(db, actor)).reduce((sum, s) => sum + s.total - s.paid, 0);
  const unread = await countUnread(db, account.id);

  return (
    <main className="@container space-y-6 p-4">
      <h1 className="sr-only">홈</h1>
      <Greeting db={db} account={account} />
      {account.approval !== "APPROVED" && <Notice>관리자의 승인을 기다리고 있습니다. 승인되면 제안을 받을 수 있습니다.</Notice>}

      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <a className={`${TILE} bg-brand text-white`} href="#offers">
            <TileBody title="받은 제안" value={`${offers.length}건`} icon={<TruckIcon className={TILE_ICON} />} />
          </a>
          <TileLink className="bg-tile-dispatch text-white" href="/orders">
            <TileBody title="내 배차" value={`${active.length}건`} icon={<ClipboardIcon className={TILE_ICON} />} />
          </TileLink>
          <TileLink className="bg-tile-settlement text-white" href="/settlements">
            <TileBody title="받을 정산" value={won(receivable)} icon={<CalculatorIcon className={TILE_ICON} />} />
          </TileLink>
          <TileLink className="bg-tile-notice text-navy" href="/notifications">
            <TileBody
              title="알림"
              value={`${unread}건`}
              icon={
                <span className="relative">
                  <BellIcon className={TILE_ICON} />
                  {unread > 0 && <span className="absolute top-0 right-0 size-3 rounded-full border-2 border-tile-notice bg-red-500" />}
                </span>
              }
            />
          </TileLink>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <PaneLink className={QUICK} href="/me">
            <PauseIcon className="size-5 text-ink-soft" />
            휴무 설정
            <NextIcon className="ml-auto size-4 text-slate-400" />
          </PaneLink>
          <PaneLink className={QUICK} href="/me" {...SAME_AS_MENU}>
            <UserIcon className="size-5 text-ink-soft" />
            내 정보
            <NextIcon className="ml-auto size-4 text-slate-400" />
          </PaneLink>
        </div>
      </div>

      <Section id="offers" title="받은 제안" count={shown.length}>
        <FilterLinks
          label="권역 필터"
          current={zone}
          options={[null, ...ZONES].map((z) => ({ value: z, label: z ? `${z}권역` : "전체", href: z ? `/?zone=${z}` : "/" }))}
        />
        <CardList empty={offers.length ? "이 권역의 제안이 없습니다." : "받은 제안이 없습니다. 새 제안이 오면 바로 표시됩니다."}>
          {shown.map((offer) => (
            <OfferCard key={offer.id} offer={offer} />
          ))}
        </CardList>
      </Section>

      {closed.length > 0 && (
        <Section title="마감된 제안" count={closed.length}>
          <ul className={`${CARD} divide-y divide-line !py-1`}>
            {closed.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-ink-soft">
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
        {active.length === 0 ? (
          <Empty>예정된 운행이 없습니다.</Empty>
        ) : (
          <ul className="space-y-3">
            <DispatchDays dispatches={active} />
          </ul>
        )}
      </Section>
    </main>
  );
}

const WEEKDAY = new Intl.DateTimeFormat("ko-KR", { weekday: "long", timeZone: "Asia/Seoul" });

async function Greeting({ db, account }: { db: Db; account: Account }) {
  const vehicle = (await findVehicle(db, account.id))!;
  const [tone, state] =
    account.approval !== "APPROVED" ? ["bg-attention text-attention-ink", "승인 대기"] : vehicle.onBreak ? ["bg-slate-200 text-ink-soft", "휴무 중"] : ["bg-done text-done-ink", "수신 중"];
  const today = now();
  return (
    <div className={`${CARD} flex items-start justify-between gap-3`}>
      <div className="space-y-1.5">
        <p className="text-lg leading-snug">
          <strong className="font-extrabold">{account.name}</strong> 님, 안녕하세요.
        </p>
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          {vehicle.id} · {vehicle.tonnage}톤
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${tone}`}>
            <span className="size-2 rounded-full bg-current" aria-hidden="true" />
            {state}
          </span>
        </p>
      </div>
      <p className="shrink-0 text-right text-sm leading-snug text-ink-soft tabular-nums">
        <span className="block font-bold text-ink">{WEEKDAY.format(today)}</span>
        {kstDate(today).replaceAll("-", ".")}
      </p>
    </div>
  );
}

const TILE = "flex min-h-32 flex-col justify-between rounded-2xl p-4 shadow-card hover:brightness-95";
const TILE_ICON = "size-9";
const QUICK = "flex min-h-12 items-center gap-2 rounded-xl border border-line bg-white px-3.5 font-semibold shadow-card hover:bg-slate-50";

/** 아래 메뉴와 같은 곳으로 가는 링크. 화면 낭독기와 키보드에는 메뉴 하나로만 보인다. */
const SAME_AS_MENU = { "aria-hidden": true, tabIndex: -1 } as const;

const TileLink = ({ className, ...props }: { className: string; href: string; children: React.ReactNode }) => <PaneLink className={`${TILE} ${className}`} {...SAME_AS_MENU} {...props} />;

const TileBody = ({ title, value, icon }: { title: string; value: string; icon: React.ReactNode }) => (
  <>
    <span className="flex items-start justify-between gap-2">
      <span className="text-[1.1875rem] leading-tight font-bold">{title}</span>
      {icon}
    </span>{" "}
    <span className="text-[1.375rem] leading-tight font-extrabold tabular-nums">{value}</span>
  </>
);

function OfferCard({ offer }: { offer: OfferSummary }) {
  return (
    <Card>
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-ink-soft">
          {offer.zone}권역 · {offer.shipper}
        </p>
        <h3 className="text-lg leading-snug font-bold">
          <Route job={offer} />
        </h3>
        <When job={offer} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <JobChips job={offer} zone={false} />
        <Fare job={offer} />
      </div>
      <OfferActions id={offer.id} accept decline />
    </Card>
  );
}

/** 거절과 수락. 거절을 누르면 사유를 고르는 칸이 한 줄을 다 쓴다. */
export function OfferActions({ id, accept, decline }: { id: number; accept: boolean; decline: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 [&_button]:w-full [&:has(>[role=group])>*]:col-span-2">
      {decline && <ConfirmCommand role="driver" action="offer.decline" input={{ id }} label="거절" note="거절하면 이 주문에 다시 빈자리가 생겨도 자동으로 제안받지 않습니다." />}
      {accept && (
        <CommandButton role="driver" action="offer.accept" input={{ id }}>
          수락
        </CommandButton>
      )}
    </div>
  );
}
