import { formatTime } from "@/domain/format";
import { pageContext } from "@/server/page";
import { listNotices } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { BellIcon, NextIcon } from "@/ui/icons";
import { PaneLink } from "@/ui/pane";
import { Empty, Page } from "@/ui/parts";

export default async function Notifications() {
  const { account, db } = await pageContext("service");
  const notices = await listNotices(db, account.id);
  const unread = notices.some((n) => !n.read);
  return (
    <Page role={account.role} title="알림">
      {unread && (
        <CommandButton role={account.role} action="notification.read" input={{ upTo: notices[0]!.id }}>
          모두 읽음으로 표시
        </CommandButton>
      )}
      {notices.length === 0 && <Empty>받은 알림이 없습니다.</Empty>}
      <ul className="overflow-hidden rounded-2xl border border-line bg-white shadow-card empty:hidden" aria-label="알림 목록">
        {notices.map(({ id, orderId, message, at, read }) => (
          <li key={id} className={`flex gap-3 border-b border-line p-4 last:border-0 ${read ? "" : "bg-blue-50"}`}>
            <span className={`relative flex size-10 shrink-0 items-center justify-center rounded-full ${read ? "bg-waste text-ink-soft" : "bg-tile-notice text-navy"}`}>
              <BellIcon />
              {!read && <span className="absolute top-0 right-0 size-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={read ? "text-ink-soft" : "font-semibold"}>
                {!read && <span className="sr-only">읽지 않음: </span>}
                {message}
              </p>
              <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-soft tabular-nums">
                {formatTime(at)}
                {orderId && (
                  <PaneLink className="inline-flex items-center py-1.5 font-semibold text-brand hover:underline" href={`/orders/${orderId}`}>
                    주문 {orderId}번 보기
                    <NextIcon className="size-3.5" />
                  </PaneLink>
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Page>
  );
}
