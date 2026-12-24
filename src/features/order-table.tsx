import type { OrderSummary } from "@/server/queries";
import { won } from "@/domain/format";
import { NextIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Empty, Flag, StatusBadge } from "@/ui/parts";
import { LINK } from "@/ui/styles";
import { JobChips, JobTime, Route } from "./job";
import { Seats } from "./order-card";

const COLUMNS = "@5xl:grid @5xl:grid-cols-[8.5rem_1fr_8.5rem_7.5rem_6.5rem_8.5rem] @5xl:items-center @5xl:gap-x-4 @5xl:px-5";

/** 관리자의 주문 목록. 넓으면 표, 좁으면 카드로 보인다. */
export function OrderTable({ orders, empty }: { orders: OrderSummary[]; empty: string }) {
  if (orders.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div className="@container">
      <div className="@5xl:overflow-hidden @5xl:rounded-2xl @5xl:border @5xl:border-line @5xl:bg-white @5xl:shadow-card">
        <div className={`hidden border-b border-line bg-slate-50 py-2.5 text-sm font-semibold text-ink-soft ${COLUMNS}`} aria-hidden="true">
          <span>상태</span>
          <span>노선 · 배출자</span>
          <span>운행 일시</span>
          <span>배차</span>
          <span className="text-right">운송료</span>
          <span />
        </div>
        <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @5xl:grid-cols-1 @5xl:gap-0">
          {orders.map((o) => (
            <li
              key={o.orderId}
              className={`min-w-0 space-y-3 rounded-2xl border border-line bg-white p-4 shadow-card @5xl:space-y-0 @5xl:rounded-none @5xl:border-x-0 @5xl:border-t-0 @5xl:py-3 @5xl:last:border-b-0 @5xl:shadow-none @5xl:hover:bg-slate-50 ${COLUMNS}`}
            >
              <p className="flex flex-wrap gap-1.5">
                <StatusBadge entity="order" status={o.status} />
                {o.delayed && <Flag>배차 지연</Flag>}
              </p>
              <div className="space-y-1.5">
                <h2 className="leading-snug font-bold">
                  <Route job={o} />
                </h2>
                <p className="text-sm text-ink-soft">
                  {o.shipper}
                  {o.source === "PHONE" && " · 전화 대행"}
                </p>
                <JobChips job={o} />
              </div>
              <p className="font-medium tabular-nums"><JobTime job={o} /></p>
              <Seats order={o} />
              <p className="text-lg font-extrabold tabular-nums @5xl:text-right @5xl:text-base">
                <span className="sr-only">운송료 </span>
                {won(o.fare)}
              </p>
              <PaneLink className={`${LINK} @5xl:justify-self-end`} href={`/admin/orders/${o.orderId}`}>
                주문 {o.orderId}번 보기
                <NextIcon className="size-4" />
              </PaneLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
