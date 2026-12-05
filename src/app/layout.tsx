import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "ThemeDock · 公众号主题库",
  description: "浏览、预览、创作公众号排版主题。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-background/90 backdrop-blur">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-5">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold tracking-tight">ThemeDock</span>
              <span className="text-xs text-muted">公众号主题库</span>
            </Link>
            <nav className="flex items-center gap-5 text-sm">
              <Link href="/" className="transition hover:text-accent">
                画廊
              </Link>
              <Link href="/admin" className="transition hover:text-accent">
                管理
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line py-8 text-center text-xs text-muted">
          ThemeDock · 主题是数据，不是代码
        </footer>
      </body>
    </html>
  );
}
