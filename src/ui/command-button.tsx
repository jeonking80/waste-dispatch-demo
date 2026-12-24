"use client";

import type { Role } from "@/domain/actor";
import type { CommandName } from "@/domain/activity";
import { PRIMARY_BUTTON } from "./styles";
import { useCommand } from "./use-command";

export function CommandButton({ role, action, input, children }: { role: Role; action: CommandName; input: object; children: React.ReactNode }) {
  const { run, busy, error } = useCommand(role, action);
  return (
    <div>
      <button className={PRIMARY_BUTTON} disabled={busy} onClick={() => run(input)}>
        {children}
      </button>
      {error && (
        <p className="pt-2 text-sm text-alert-ink" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
