"use client";

import Link from "next/link";
import { useState } from "react";
import { HeartIcon } from "@/components/icons";

/**
 * 收藏按钮。
 *
 * 初始状态由服务端直出（`initialFavorited`）：不再在挂载后请求
 * `/api/favorites` 再比对——那个接口返回的是主题主键，而这里
 * 只有 slug，比对永远失败，刷新后按钮会「失忆」。
 *
 * 两种形态：
 * - full：详情卡片式整行按钮（保留给将来的嵌入场景）
 * - compact：排版页顶栏的高 36px 图标按钮
 */
export function ThemeFavoriteButton({
  slug,
  initialCount,
  initialFavorited = false,
  variant = "full",
}: {
  slug: string;
  initialCount: number;
  initialFavorited?: boolean;
  variant?: "full" | "compact";
}) {
  const [favorited, setFavorited] = useState(initialFavorited);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setBusy(true);
    setError("");

    try {
      const response = await fetch(`/api/favorites/${encodeURIComponent(slug)}`, {
        method: favorited ? "DELETE" : "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "操作失败");
        return;
      }

      setFavorited(!favorited);
      if (typeof data.count === "number") setCount(data.count);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const label = favorited ? "取消收藏" : "收藏这个主题";

  if (variant === "compact") {
    return (
      <span className="relative inline-flex">
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          aria-pressed={favorited}
          aria-label={label}
          title={label}
          className={`inline-flex h-9 items-center gap-1.5 border px-2.5 text-xs transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            favorited
              ? "border-accent bg-accent-soft text-accent-strong"
              : "border-line text-ink-soft hover:border-rule hover:text-foreground"
          }`}
        >
          <HeartIcon className="h-3.5 w-3.5" />
          <span className="font-mono tabular-nums">{count}</span>
        </button>
        {error ? (
          <span
            role="alert"
            className="absolute right-0 top-full z-10 mt-1 whitespace-nowrap bg-red-50 px-2 py-1 text-[10px] text-red-700 ring-1 ring-red-200"
          >
            {error}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={favorited}
        className={`inline-flex h-11 w-full items-center justify-between gap-2 border px-4 text-sm transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          favorited
            ? "border-accent bg-accent-soft text-accent-strong"
            : "border-line bg-card text-ink-soft hover:border-rule hover:text-foreground"
        }`}
      >
        <span className="inline-flex items-center gap-2">
          <HeartIcon className="h-4 w-4" />
          {favorited ? "已收藏" : "收藏这个主题"}
        </span>
        <span className="font-mono text-xs">{count}</span>
      </button>
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
      {favorited ? (
        <Link
          href="/favorites"
          className="mt-2 inline-block text-[11px] text-muted underline underline-offset-4 transition hover:text-foreground"
        >
          查看全部收藏
        </Link>
      ) : null}
    </div>
  );
}
