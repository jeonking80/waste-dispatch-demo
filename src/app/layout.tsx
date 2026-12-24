import type { Metadata } from "next";
import { panePrefix } from "@/domain/pane";
import { currentPane } from "@/server/session";
import { PaneProvider } from "@/ui/pane";
import "./globals.css";

export const metadata: Metadata = { title: "스마트배차 · 건설폐기물 배차 데모" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-dvh bg-app text-ink antialiased">
        <PaneProvider prefix={panePrefix(await currentPane())}>{children}</PaneProvider>
      </body>
    </html>
  );
}
