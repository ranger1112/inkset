import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "页面不存在 · Inkset",
};

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-start px-6 py-24 sm:px-10">
      <span className="eyebrow">404 · 页面不存在</span>
      <h1 className="display mt-5 text-[clamp(2rem,6vw,3rem)] font-bold leading-[1.1] tracking-tight">
        这里没有内容
      </h1>
      <p className="mt-4 max-w-lg text-sm leading-7 text-ink-soft">
        链接可能已经失效，或者主题已被下架。去画廊看看其他主题吧。
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex h-11 items-center border border-rule bg-accent-strong px-5 text-sm font-medium text-background transition hover:bg-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        回到画廊
      </Link>
    </div>
  );
}
