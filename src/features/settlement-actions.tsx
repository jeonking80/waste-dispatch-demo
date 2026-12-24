import type { Role } from "@/domain/actor";
import type { Action } from "@/domain/transitions";
import type { Payment, SettlementSummary } from "@/server/queries";
import { CommandButton } from "@/ui/command-button";
import { ConfirmCommand } from "@/ui/confirm-command";
import { PayForm } from "./pay-form";
import { ResolveForm } from "./resolve-form";

interface Props {
  settlement: SettlementSummary;
  /** 이의를 처리할 때 취소할 지급을 고르는 데 쓴다. */
  payments: Payment[];
  role: Role;
  actions: Action[];
}

/** 정산 1건에 지금 할 수 있는 행동. actions에 있는 것만 보여 준다. */
export function SettlementActions({ settlement: s, payments, role, actions }: Props) {
  if (actions.length === 0) return null;
  const remaining = s.total - s.paid;
  // 업체 로그인이 없는 소속 업체의 일은 관리자가 대신한다.
  const onBehalf = role === "admin" ? " 대행" : "";
  return (
    <div className="flex flex-col items-stretch gap-3 @lg:items-start print:hidden">
      {/* 남은 금액이 바뀌면 입력을 새로 시작한다. */}
      {actions.includes("settlement.pay") && <PayForm key={`pay-${remaining}`} id={s.id} remaining={remaining} disputed={s.disputedBy !== null} />}
      {actions.includes("settlement.receive") && (
        <CommandButton role={role} action="settlement.receive" input={{ id: s.id }}>
          {`수령 확인${onBehalf}`}
        </CommandButton>
      )}
      {actions.includes("settlement.dispute") && (
        <ConfirmCommand role={role} action="settlement.dispute" input={{ id: s.id }} label={`이의 제기${onBehalf}`} note="관리자가 처리할 때까지 수령을 확인할 수 없습니다." />
      )}
      {actions.includes("settlement.resolve") && (
        <ResolveForm
          key={`resolve-${s.total}-${s.paid}`}
          id={s.id}
          total={s.total}
          paid={s.paid}
          payments={payments.filter((p) => !p.voidReason).map(({ id, amount, paidOn }) => ({ id, amount, paidOn }))}
        />
      )}
    </div>
  );
}
