"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type WorkspaceTheme = {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: string;
  version: string;
  category: string | null;
  tags: string[];
  reviewNote: string | null;
  updatedAt: string;
};

const STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  pending: "待审核",
  published: "已发布",
  rejected: "已驳回",
  taken_down: "已下架",
};

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-[#f4ecdc] text-[#8a6423]",
  pending: "bg-[#e5edf9] text-[#315d9a]",
  published: "bg-[#e3f1ea] text-[#23624f]",
  rejected: "bg-[#f7e4e2] text-[#9a3b33]",
  taken_down: "bg-[#eee9e2] text-[#6b645c]",
};

const GROUPS: { key: string; title: string; hint: string }[] = [
  { key: "draft", title: "草稿", hint: "还没提交，随时可以继续改" },
  { key: "pending", title: "待审核", hint: "已提交，内容已锁定" },
  { key: "published", title: "已发布", hint: "已经在画廊里了" },
  { key: "rejected", title: "已驳回", hint: "看看理由，改完可以重新提交" },
];

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export function WorkspaceClient({
  themes,
  emailVerified,
}: {
  themes: WorkspaceTheme[];
  emailVerified: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(id: string) {
    setBusyId(id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/workspace/themes/${id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "提交失败");
        return;
      }

      setNotice("已提交，等待审核");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId("");
    }
  }

  async function withdraw(id: string) {
    setBusyId(id);
    setError("");
    setNotice("");

    try {
      // 撤回 = 改回草稿，复用已有编辑接口的语义
      const response = await fetch(`/api/workspace/themes/${id}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "撤回失败");
        return;
      }

      setNotice("已撤回成草稿");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId("");
    }
  }

  const total = themes.length;

  return (
    <div className="w-full px-6 pb-20 pt-10 sm:px-10 lg:px-16">
      <header className="border-b-2 border-rule pb-6">
        <div className="flex items-center gap-3">
          <span className="eyebrow">Workspace · 我的投稿</span>
          <span className="h-px flex-1 bg-line" />
          <Link
            href={`/typeset/${themes[0]?.slug ?? "paper-minimal"}`}
            className="text-xs text-muted transition hover:text-foreground"
          >
            去排版
          </Link>
        </div>
        <h1 className="display mt-4 text-[clamp(1.8rem,4.5vw,2.4rem)] font-bold leading-[1.15] tracking-tight">
          投稿工作台
        </h1>
        <p className="mt-3 max-w-prose text-sm leading-6 text-ink-soft">
          共 {total} 个主题。提交后管理员会在审核队列里处理，驳回时会写清理由。
        </p>
      </header>

      {!emailVerified ? (
        <p className="mt-6 border border-[#dcc3a0] bg-[#faf1e3] px-4 py-3 text-sm text-[#8a6423]">
          投稿前需要先验证邮箱。去{" "}
          <Link href="/account" className="underline underline-offset-4">
            我的账号
          </Link>{" "}
          查看验证状态。
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-5 border border-[#bcded0] bg-[#eef6f1] px-4 py-3 text-sm text-[#23624f]">
          {notice}
        </p>
      ) : null}

      {total === 0 ? (
        <div className="mt-8 border border-dashed border-line-strong px-6 py-16 text-center">
          <p className="display text-xl font-bold">还没有投稿</p>
          <p className="mt-2 text-sm leading-6 text-muted">
            先在任意主题的
            <Link href="/" className="mx-1 text-accent underline underline-offset-4">
              排版页
            </Link>
            微调并保存成「我的风格」，再到「我的账号」点击投稿。
          </p>
        </div>
      ) : (
        GROUPS.map((group) => {
          const items = themes.filter((theme) => theme.status === group.key);
          if (items.length === 0) return null;

          return (
            <section key={group.key} className="mt-10">
              <div className="flex items-baseline justify-between border-b border-rule pb-2">
                <h2 className="text-sm font-semibold">
                  {group.title}
                  <span className="ml-2 font-mono text-[11px] text-muted">
                    {items.length}
                  </span>
                </h2>
                <span className="text-[11px] text-muted">{group.hint}</span>
              </div>

              <ul className="divide-y divide-line">
                {items.map((theme) => (
                  <li key={theme.id} className="py-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <p className="display truncate text-base font-bold">
                          {theme.name}
                        </p>
                        <p className="mt-1 truncate font-mono text-[11px] text-muted">
                          /{theme.slug} · v{theme.version} · {formatDate(theme.updatedAt)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[11px] ${
                            STATUS_STYLE[theme.status] ?? "bg-[#eee9e2] text-[#6b645c]"
                          }`}
                        >
                          {STATUS_LABEL[theme.status] ?? theme.status}
                        </span>

                        {theme.status === "draft" || theme.status === "rejected" ? (
                          <>
                            <Link
                              href={`/typeset/${theme.slug}`}
                              className="inline-flex min-h-11 items-center border border-line px-3 text-[11px] text-ink-soft transition hover:border-rule hover:text-foreground"
                            >
                              预览
                            </Link>
                            <Link
                              href={`/workspace/${theme.id}/edit`}
                              className="inline-flex min-h-11 items-center border border-line px-3 text-[11px] text-ink-soft transition hover:border-rule hover:text-foreground"
                            >
                              编辑
                            </Link>
                            <button
                              type="button"
                              onClick={() => submit(theme.id)}
                              disabled={busyId === theme.id || !emailVerified}
                              className="inline-flex min-h-11 items-center border border-rule bg-foreground px-3 text-[11px] font-medium text-background transition hover:bg-accent-strong disabled:opacity-50"
                            >
                              {busyId === theme.id ? "提交中…" : "提交审核"}
                            </button>
                          </>
                        ) : null}

                        {theme.status === "pending" ? (
                          <button
                            type="button"
                            onClick={() => withdraw(theme.id)}
                            disabled={busyId === theme.id}
                            className="inline-flex min-h-11 items-center border border-line px-3 text-[11px] text-ink-soft transition hover:border-rule hover:text-foreground disabled:opacity-50"
                          >
                            {busyId === theme.id ? "撤回中…" : "撤回"}
                          </button>
                        ) : null}

                        {theme.status === "published" ? (
                          <Link
                            href={`/typeset/${theme.slug}`}
                            className="inline-flex min-h-11 items-center border border-line px-3 text-[11px] text-ink-soft transition hover:border-rule hover:text-foreground"
                          >
                            查看
                          </Link>
                        ) : null}
                      </div>
                    </div>

                    {theme.reviewNote ? (
                      <p className="mt-3 border-l-2 border-[#9a3b33] bg-[#f7e4e2] px-3 py-2 text-xs leading-5 text-[#9a3b33]">
                        驳回理由：{theme.reviewNote}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
