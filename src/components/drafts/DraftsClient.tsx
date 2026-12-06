"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type DraftItem = {
  id: string;
  themeSlug: string;
  themeName: string | null;
  excerpt: string;
  chars: number;
  updatedAt: string;
};

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const datePart = `${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
  const timePart = `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
  return sameYear
    ? `${datePart} ${timePart}`
    : `${date.getFullYear()}-${datePart} ${timePart}`;
}

export function DraftsClient({ drafts }: { drafts: DraftItem[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  async function remove(id: string) {
    if (!window.confirm("删除这篇草稿？内容无法恢复。")) return;

    setBusyId(id);
    setError("");
    try {
      const response = await fetch(`/api/drafts/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(typeof data.error === "string" ? data.error : "删除失败");
        return;
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="w-full px-6 pb-20 pt-10 sm:px-10 lg:px-16">
      <header className="border-b-2 border-rule pb-8">
        <div className="flex items-center gap-3">
          <span className="eyebrow">Drafts · 草稿</span>
          <span className="h-px flex-1 bg-line" />
          <span className="eyebrow">{drafts.length} 篇</span>
        </div>
        <h1 className="display mt-6 text-[clamp(2rem,6vw,3.2rem)] font-bold leading-[1.1] tracking-tight">
          我的草稿
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-7 text-ink-soft">
          在排版页写的内容会自动保存到这里。草稿是纯 Markdown，随时可以换个主题继续写。
        </p>
      </header>

      {error ? (
        <p
          role="alert"
          className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      {drafts.length === 0 ? (
        <div className="mt-10 border border-dashed border-line-strong px-6 py-16 text-center">
          <p className="display text-xl font-bold">还没有草稿</p>
          <p className="mt-2 text-sm text-muted">
            去{" "}
            <Link href="/" className="text-accent underline underline-offset-4">
              画廊
            </Link>{" "}
            挑一个主题开始写，内容会自动保存。
          </p>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {drafts.map((draft) => (
            <li
              key={draft.id}
              className="flex flex-wrap items-baseline justify-between gap-4 py-5"
            >
              <div className="min-w-0 flex-1">
                <Link
                  href={`/typeset/${draft.themeSlug}?draft=${draft.id}`}
                  className="group block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <p className="display truncate text-base font-bold transition group-hover:text-accent">
                    {draft.excerpt || "（空白草稿）"}
                  </p>
                  <p className="mt-1.5 font-mono text-[11px] text-muted">
                    {draft.themeName ?? `/${draft.themeSlug}`} · {draft.chars} 字 ·{" "}
                    {formatDate(draft.updatedAt)}
                  </p>
                </Link>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href={`/typeset/${draft.themeSlug}?draft=${draft.id}`}
                  className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  继续写
                </Link>
                <button
                  type="button"
                  onClick={() => remove(draft.id)}
                  disabled={busyId === draft.id}
                  className="inline-flex min-h-11 items-center px-2 text-xs text-muted transition hover:text-red-600 disabled:opacity-50"
                >
                  {busyId === draft.id ? "删除中…" : "删除"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-12 border-t border-line pt-4 text-xs leading-5 text-muted">
        最多保留 50 篇。删掉旧草稿可以腾出位置。
      </p>
    </div>
  );
}
