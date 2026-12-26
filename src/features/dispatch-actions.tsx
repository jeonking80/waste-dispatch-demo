import type { Role } from "@/domain/actor";
import type { Action } from "@/domain/transitions";
import { CommandButton } from "@/ui/command-button";
import { ConfirmCommand } from "@/ui/confirm-command";

/** 한 번 더 확인하고 사유를 고르는 행동. 위에서부터 보여 준다. */
const CONFIRMED: [action: Action, label: string, note: string][] = [
  ["dispatch.approve", "정상 처리", "완료를 확인한 것으로 처리하고 정산 장부에 등록합니다(지급 대기). 되돌릴 수 없습니다."],
  ["dispatch.requestRework", "보완 요청", "기사가 다시 보고해야 합니다. 이번 보고도 기록에 남습니다."],
  ["dispatch.confirmFor", "대리 확인", "배출자를 대신해 완료를 확인하고 정산 장부에 등록합니다(지급 대기). 되돌릴 수 없고 배출자에게 알립니다."],
  ["dispatch.flag", "이상 신고", "관리자가 확인할 때까지 완료 처리와 정산이 멈춥니다."],
  ["dispatch.revoke", "회수", "되돌릴 수 없고 이 운행은 정산하지 않습니다. 운행 시작 시각 전이면 다른 기사에게 다시 제안합니다."],
  ["dispatch.cancel", "배차 취소", "되돌릴 수 없습니다. 운행 시작 시각 전이면 다른 기사에게 다시 제안합니다."],
];

/** 배차 1건에 지금 할 수 있는 행동. actions에 있는 것만 보여 준다. */
export function DispatchActions({ id, role, actions }: { id: number; role: Role; actions: Action[] }) {
  const shown = CONFIRMED.filter(([action]) => actions.includes(action));
  const confirm = actions.includes("dispatch.confirm");
  if (!confirm && shown.length === 0) return null;
  return (
    <div className="flex flex-col items-stretch gap-3 @lg:flex-row @lg:flex-wrap @lg:items-start">
      {confirm && (
        <CommandButton role={role} action="dispatch.confirm" input={{ id }}>
          완료 확인
        </CommandButton>
      )}
      {shown.map(([action, label, note]) => (
        <ConfirmCommand key={action} role={role} action={action} input={{ id }} label={label} note={note} />
      ))}
    </div>
  );
}
