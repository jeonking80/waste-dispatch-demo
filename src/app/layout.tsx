import type { Metadata } from "next";
import { panePrefix } from "@/domain/pane";
import { currentPane } from "@/server/session";
import { PaneProvider } from "@/ui/pane";
import "./globals.css";

export const metadata: Metadata = { title: "건설폐기물 스마트 배차 데모" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-dvh bg-stone-50 text-stone-900">
        <p className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-950">가상 데이터로 만든 시연용</p>
        <PaneProvider prefix={panePrefix(await currentPane())}>{children}</PaneProvider>
      </body>
    </html>
  );
}
