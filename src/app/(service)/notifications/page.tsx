import { formatTime } from "@/domain/format";
import { pageContext } from "@/server/page";
import { listNotices } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { PaneLink } from "@/ui/pane";
import { Page } from "@/ui/parts";

export default async function Notifications() {
  const { account, db } = await pageContext("service");
  const notices = await listNotices(db, account.id);
  const unread = notices.some((n) => !n.read);
  return (
    <Page title="알림">
      {unread && (
        <CommandButton role={account.role} action="notification.read" input={{ upTo: notices[0]!.id }}>
          모두 읽음으로 표시
        </CommandButton>
      )}
      {notices.length === 0 && <p className="text-stone-600">받은 알림이 없습니다.</p>}
      <ul className="space-y-2" aria-label="알림 목록">
        {notices.map(({ id, orderId, message, at, read }) => (
          <li key={id} className="border-b border-stone-200 pb-2">
            <span className={read ? "" : "font-semibold"}>
              {!read && <span className="sr-only">읽지 않음: </span>}
              {message}
            </span>
            <span className="block text-sm text-stone-600">
              {formatTime(at)}
              {orderId && (
                <>
                  {" · "}
                  <PaneLink className="inline-block py-2 underline underline-offset-4 hover:text-emerald-800" href={`/orders/${orderId}`}>
                    주문 {orderId}번 보기
                  </PaneLink>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
