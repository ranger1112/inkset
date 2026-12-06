"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckIcon } from "@/components/icons";

type PendingTheme = {
  id: string;
  slug: string;
  name: string;
  description: string;
  version: string;
  category: string | null;
  tags: string[];
  tokens: unknown;
  author: string;
  authorEmail: string | null;
  submittedAt: string;
};

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export function ReviewQueue({ themes }: { themes: PendingTheme[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState("");
  const [rejectingId, setRejectingId] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function approve(id: string) {
    setBusyId(id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/admin/themes/${id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "通过失败");
        return;
      }

      setNotice("已通过并发布");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId("");
    }
  }

  async function reject(id: string) {
    setBusyId(id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/admin/themes/${id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(
          typeof data.error === "string" ? data.error : "驳回失败，请填写理由",
        );
        return;
      }

      setNotice("已驳回，创作者能看到理由");
      setRejectingId("");
      setNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="w-full px-6 pb-20 pt-10 sm:px-10 lg:px-16">
      <div className="flex items-center justify-between border-b border-line pb-3">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center text-xs text-ink-soft transition hover:text-foreground"
        >
          ← 返回后台
        </Link>
        <span className="eyebrow">审核队列</span>
      </div>

      <header className="mt-6 border-b-2 border-rule pb-6">
        <h1 className="display text-[clamp(1.8rem,4.5vw,2.4rem)] font-bold leading-[1.15] tracking-tight">
          待审主题
        </h1>
        <p className="mt-3 max-w-prose text-sm leading-6 text-ink-soft">
          {themes.length === 0
            ? "队列是空的，暂时没有需要处理的投稿。"
            : `${themes.length} 个主题等待处理，按提交时间从早到晚排列。`}
        </p>
      </header>

      {error ? (
        <p role="alert" className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-5 inline-flex items-center gap-2 border border-[#bcded0] bg-[#eef6f1] px-4 py-3 text-sm text-[#23624f]">
          <CheckIcon className="h-4 w-4" />
          {notice}
        </p>
      ) : null}

      {themes.length === 0 ? (
        <div className="mt-8 border border-dashed border-line-strong px-6 py-16 text-center">
          <p className="display text-xl font-bold">队列是空的</p>
          <p className="mt-2 text-sm text-muted">创作者提交后会自动出现在这里。</p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {themes.map((theme) => (
            <li key={theme.id} className="py-6">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <p className="display truncate text-lg font-bold">{theme.name}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted">
                    /{theme.slug} · v{theme.version} · 提交于 {formatDate(theme.submittedAt)}
                  </p>
                  <p className="mt-2 text-xs text-ink-soft">
                    作者：{theme.author}
                    {theme.authorEmail ? ` · ${theme.authorEmail}` : ""}
                  </p>
                </div>

                <Link
                  href={`/typeset/${theme.slug}`}
                  className="inline-flex min-h-11 items-center border border-line px-3 text-[11px] text-ink-soft transition hover:border-rule hover:text-foreground"
                >
                  查看预览
                </Link>
              </div>

              <p className="mt-3 max-w-prose text-sm leading-6 text-ink-soft">{theme.description}</p>

              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
                {theme.tags.map((tag) => (
                  <span key={tag} className="text-[11px] text-muted">
                    {tag}
                  </span>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => approve(theme.id)}
                  disabled={busyId === theme.id}
                  className="inline-flex min-h-11 items-center border border-rule bg-foreground px-4 text-xs font-medium text-background transition hover:bg-accent-strong disabled:opacity-50"
                >
                  {busyId === theme.id ? "处理中…" : "通过并发布"}
                </button>

                {rejectingId === theme.id ? (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="驳回理由（创作者能看到）"
                      maxLength={500}
                      className="h-11 min-w-0 flex-1 border border-rule bg-background px-3 text-xs outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => reject(theme.id)}
                      disabled={busyId === theme.id || !note.trim()}
                      className="inline-flex min-h-11 items-center border border-[#9a3b33] bg-[#9a3b33] px-4 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-50"
                    >
                      确认驳回
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectingId("");
                        setNote("");
                      }}
                      className="inline-flex min-h-11 items-center px-2 text-xs text-muted transition hover:text-foreground"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRejectingId(theme.id);
                      setNote("");
                    }}
                    className="inline-flex min-h-11 items-center border border-line px-4 text-xs text-ink-soft transition hover:border-[#9a3b33] hover:text-[#9a3b33]"
                  >
                    驳回
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
