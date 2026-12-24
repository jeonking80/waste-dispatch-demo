"use client";

import { useState } from "react";
import { needsReason, type CommandName } from "@/domain/activity";
import type { Role } from "@/domain/actor";
import { reasonsFor } from "@/domain/reasons";
import { FIELD, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./styles";
import { useCommand } from "./use-command";

interface Props {
  role: Role;
  action: CommandName;
  input: object;
  label: string;
  /** 누르면 무엇이 달라지는지 */
  note: string;
}

/** 되돌릴 수 없는 일은 한 번 더 확인한다. 사유가 있는 행동은 여기서 고른다. */
export function ConfirmCommand({ role, action, input, label, note }: Props) {
  const { run, busy, error } = useCommand(role, action);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const reasons = Object.entries(reasonsFor(action, role));
  const required = needsReason(action);

  if (!open) {
    return (
      <button className={SECONDARY_BUTTON} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="space-y-3 w-full rounded-xl border border-slate-300 bg-slate-50 p-4" role="group" aria-label={label}>
      <p>{note}</p>
      {reasons.length > 0 && (
        <label className="block space-y-1">
          <span className="font-medium">사유{required ? "" : "(선택)"}</span>
          <select className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">{required ? "골라 주세요" : "고르지 않음"}</option>
            {reasons.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-col gap-2 @lg:flex-row">
        <button className={PRIMARY_BUTTON} disabled={busy || (required && !reason)} onClick={() => run(reason ? { ...input, reason } : input)}>
          {label} 확정
        </button>
        <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => setOpen(false)}>
          닫기
        </button>
      </div>
      {error && (
        <p className="text-sm text-alert-ink" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
