import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { SiteNav } from "@/components/SiteNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Inkset · 公众号主题库",
  description: "浏览、预览、创作公众号排版主题。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-20 border-b border-rule/85 bg-background/92 backdrop-blur-sm">
          <div className="flex h-16 w-full items-center justify-between px-6 sm:px-10 lg:px-16">
            <Link
              href="/"
              className="group flex min-h-11 items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <BrandMark />
              <span className="flex flex-col leading-none">
                <span className="display text-[19px] font-bold tracking-tight">
                  Inkset
                </span>
                <span className="eyebrow mt-1">公众号主题库</span>
              </span>
            </Link>
            <SiteNav />
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-rule">
          <div className="flex w-full flex-col gap-6 px-6 py-10 sm:flex-row sm:items-end sm:justify-between sm:px-10 lg:px-16">
            <div>
              <p className="display text-lg font-bold">Inkset</p>
              <p className="mt-2 max-w-sm text-xs leading-6 text-muted">
                主题是数据，不是代码。受限 JSON 设计令牌，可实时预览、一键复制，
                无 CSS/JS 注入。
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted">
              <span className="eyebrow !text-[10px]">Inkset · 2026</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
