"use client";

import { useEffect, useState } from "react";
import { HeartIcon } from "@/components/icons";

export function ThemeFavoriteButton({
  slug,
  initialCount,
}: {
  slug: string;
  initialCount: number;
}) {
  const [favorited, setFavorited] = useState(false);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/favorites", { credentials: "same-origin" })
      .then((response) => response.json())
      .then((data: { themeIds?: string[] }) => {
        if (cancelled) return;
        setFavorited(Boolean(data.themeIds?.includes(slug)));
      })
      .catch(() => {
        if (!cancelled) setFavorited(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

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
        <a
          href="/favorites"
          className="mt-2 inline-block text-[11px] text-muted underline underline-offset-4 transition hover:text-foreground"
        >
          查看全部收藏
        </a>
      ) : null}
    </div>
  );
}
