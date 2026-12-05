import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { SiteNav } from "@/components/SiteNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "ThemeDock · 公众号主题库",
  description: "浏览、预览、创作公众号排版主题。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-20 border-b border-line/80 bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
            <Link href="/" className="group flex items-center gap-3">
              <BrandMark />
              <span className="flex flex-col leading-tight">
                <span className="font-mono text-lg font-bold tracking-tight">
                  ThemeDock
                </span>
                <span className="text-[11px] text-muted">公众号主题库</span>
              </span>
            </Link>
            <SiteNav />
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line/80 bg-background/60 py-10">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-2 px-5 text-center">
            <p className="text-sm font-medium text-ink-soft">
              ThemeDock · 主题是数据，不是代码
            </p>
            <p className="text-xs text-muted">
              受限 JSON 设计令牌 · 可预览、可导出、无 CSS/JS 注入
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
