/** 읽지 않은 알림 수. 링크 이름은 "알림 3건 읽지 않음"이 된다. */
export function Unread({ count, className = "" }: { count: number; className?: string }) {
  if (count === 0) return null;
  return (
    <span className={`rounded-full bg-red-600 px-1.5 text-xs leading-[1.125rem] font-bold text-white ${className}`}>
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{`${count}건 읽지 않음`}</span>
    </span>
  );
}
