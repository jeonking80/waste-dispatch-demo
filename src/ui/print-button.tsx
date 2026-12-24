"use client";

import { SECONDARY_BUTTON } from "./styles";

export function PrintButton({ children }: { children: React.ReactNode }) {
  return (
    <button className={`${SECONDARY_BUTTON} print:hidden`} onClick={() => window.print()}>
      {children}
    </button>
  );
}
