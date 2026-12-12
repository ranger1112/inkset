"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * 根级错误边界。
 *
 * Next 16 的错误组件使用 `retry()`（重新请求并渲染）而不是旧的
 * `reset()`；对数据库暂时不可用这类瞬时错误，retry 才是正确语义。
 */
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    // 生产环境服务端错误只会带 digest，详细堆栈在服务端日志里
    console.error("[app] route error", error);
  }, [error]);

  const digest =
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
      ? (error as { digest: string }).digest
      : "";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-start px-6 py-24 sm:px-10">
      <span className="eyebrow">Error · 出错了</span>
      <h1 className="display mt-5 text-[clamp(2rem,6vw,3rem)] font-bold leading-[1.1] tracking-tight">
        页面没有加载出来
      </h1>
      <p className="mt-4 max-w-lg text-sm leading-7 text-ink-soft">
        可能是数据库暂时不可用，或者网络波动。稍后重试通常就能恢复。
      </p>

      {digest ? (
        <p className="mt-3 font-mono text-[11px] text-muted">
          错误编号 {digest}
        </p>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex h-11 items-center border border-rule bg-accent-strong px-5 text-sm font-medium text-background transition hover:bg-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          重试
        </button>
        <Link
          href="/"
          className="inline-flex h-11 items-center border border-line px-5 text-sm text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          回到画廊
        </Link>
      </div>
    </div>
  );
}
