import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Tennis Watch",
  description: "테니스 코트 예약이 언제 열리는지 달력으로 봅니다",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full bg-stone-100 text-stone-900 dark:bg-stone-950 dark:text-stone-100">{children}</body>
    </html>
  );
}
