"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { DownloadIcon, HeartIcon } from "@/components/icons";
import {
  adminFetch,
  clearAdminToken,
  getAdminToken,
  setAdminToken,
} from "@/lib/admin-client";

type ThemeRow = {
  id: string;
  slug: string;
  name: string;
  status: string;
  version: string;
  downloads: number;
  favorites: number;
  updatedAt: string;
  tokens?: { page?: { background?: string; color?: string }; link?: { color?: string } };
};

const STATUS_LABEL: Record<string, string> = {
  published: "已发布",
  draft: "草稿",
  pending: "待审核",
  rejected: "已驳回",
  taken_down: "已下架",
};

const STATUS_STYLE: Record<string, string> = {
  published: "bg-[#e3f1ea] text-[#23624f]",
  draft: "bg-[#f4ecdc] text-[#8a6423]",
  pending: "bg-[#e5edf9] text-[#315d9a]",
  rejected: "bg-[#f7e4e2] text-[#9a3b33]",
  taken_down: "bg-[#eee9e2] text-[#6b645c]",
};

export default function AdminPage() {
  const [tokenInput, setTokenInput] = useState("");
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [themes, setThemes] = useState<ThemeRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadThemes = useCallback(async () => {
    const response = await adminFetch("/api/admin/themes");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "加载主题失败");
    }
    setThemes(data.themes ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = getAdminToken();
      if (saved) {
        try {
          const response = await fetch("/api/admin/verify", {
            headers: { "x-admin-token": saved },
          });
          if (!response.ok) throw new Error("invalid token");
          if (cancelled) return;
          // 先加载数据再进入已登录态：列表失败时保持未登录，避免空表格无提示
          await loadThemes();
          if (cancelled) return;
          setAuthed(true);
          setTokenInput(saved);
        } catch {
          clearAdminToken();
        }
      }
      if (!cancelled) setChecking(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [loadThemes]);

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const token = tokenInput.trim();
      const response = await fetch("/api/admin/verify", {
        headers: { "x-admin-token": token },
      });
      if (!response.ok) {
        throw new Error(
          response.status === 429
            ? "尝试次数过多，请稍后再试"
            : "令牌不正确，或者服务端没有配置 ADMIN_TOKEN",
        );
      }
      setAdminToken(token);
      await loadThemes();
      setAuthed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    clearAdminToken();
    setAuthed(false);
    setTokenInput("");
    setThemes([]);
  }

  if (checking) {
    return (
      <div className="mx-auto max-w-md px-5 py-24">
        <p className="eyebrow">Admin</p>
        <div className="mt-6 space-y-3">
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-5 w-1/2" />
          <div className="skeleton h-11 w-full" />
        </div>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="mx-auto w-full max-w-md px-5 py-20">
        <div className="border border-rule bg-card p-8 shadow-lift">
          <p className="eyebrow">Admin · 编辑部</p>
          <h1 className="display mt-3 text-3xl font-bold tracking-tight">
            进入管理后台
          </h1>
          <p className="mt-3 text-sm leading-6 text-ink-soft">
            输入 <code className="bg-[#efe9dc] px-1.5 py-0.5 font-mono text-xs">.env</code>{" "}
            里的 <code className="bg-[#efe9dc] px-1.5 py-0.5 font-mono text-xs">ADMIN_TOKEN</code>。
            P0 阶段只有管理员能创建和发布主题。
          </p>
          <form onSubmit={login} className="mt-6 space-y-3">
            <input
              type="password"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              placeholder="ADMIN_TOKEN"
              autoComplete="current-password"
              className="h-11 w-full border border-rule bg-background px-4 font-mono text-sm outline-none transition focus:border-accent"
            />
            <button
              type="submit"
              disabled={busy || !tokenInput.trim()}
              className="h-11 w-full border border-rule bg-foreground text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-50"
            >
              {busy ? "验证中…" : "进入"}
            </button>
          </form>
          {error ? (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {error}
            </p>
          ) : null}
          <p className="mt-5 border-t border-line pt-4 text-xs leading-5 text-muted">
            令牌只存在当前标签页的 sessionStorage，关闭标签页即失效。
          </p>
        </div>
      </div>
    );
  }

  const published = themes.filter((theme) => theme.status === "published").length;
  const drafts = themes.filter((theme) => theme.status === "draft").length;
  const totalDownloads = themes.reduce((sum, t) => sum + t.downloads, 0);

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-10">
      <div className="border-b-2 border-rule pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Admin · 编辑部后台</p>
            <h1 className="display mt-3 text-[clamp(2rem,5vw,2.5rem)] font-bold leading-[1.15] tracking-tight">
              主题管理
            </h1>
            <p className="mt-3 text-sm text-ink-soft">
              官方主题、草稿和发布状态都在这里。
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/import"
              className="border border-line px-5 py-2.5 text-sm text-ink-soft transition hover:border-rule hover:text-foreground"
            >
              从文章导入
            </Link>
            <Link
              href="/admin/themes/new"
              className="border border-rule bg-foreground px-5 py-2.5 text-sm font-medium text-background transition hover:bg-accent-strong"
            >
              新建主题
            </Link>
            <button
              type="button"
              onClick={logout}
              className="border border-line px-5 py-2.5 text-sm text-ink-soft transition hover:border-rule hover:text-foreground"
            >
              退出
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-8 grid grid-cols-2 border-y border-rule sm:grid-cols-4">
        <AdminStat label="全部主题" value={themes.length} />
        <AdminStat label="已发布" value={published} tone="accent" />
        <AdminStat label="草稿" value={drafts} tone="warm" />
        <AdminStat label="总下载" value={totalDownloads} mono />
      </div>

      <div className="mt-8">
        <div className="hidden grid-cols-[1fr_130px_100px_130px_90px] gap-3 border-b border-rule px-1 pb-2 sm:grid">
          <span className="eyebrow">主题</span>
          <span className="eyebrow">状态</span>
          <span className="eyebrow">版本</span>
          <span className="eyebrow text-right">数据</span>
          <span className="eyebrow text-right">操作</span>
        </div>
        {themes.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <p className="text-sm text-muted">还没有主题。</p>
            <Link
              href="/admin/themes/new"
              className="mt-4 inline-block border border-rule bg-foreground px-5 py-2 text-sm font-medium text-background transition hover:bg-accent-strong"
            >
              新建第一个主题
            </Link>
          </div>
        ) : (
          themes.map((theme) => (
            <div
              key={theme.id}
              className="flex flex-col gap-3 border-b border-line px-1 py-4 transition last:border-b-0 hover:bg-card/60 sm:grid sm:grid-cols-[1fr_130px_100px_130px_90px] sm:items-center"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden
                  className="grid h-9 w-9 shrink-0 place-items-center border border-line"
                  style={{ background: theme.tokens?.page?.background ?? "#f4f1ea" }}
                >
                  <span
                    className="h-3.5 w-3.5"
                    style={{ background: theme.tokens?.link?.color ?? "#1f4f49" }}
                  />
                </span>
                <div className="min-w-0">
                  <p className="display truncate text-base font-bold">{theme.name}</p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                    /{theme.slug}
                  </p>
                </div>
              </div>
              <span
                className={`w-fit px-2 py-0.5 text-[11px] ${
                  STATUS_STYLE[theme.status] ?? "bg-[#eee9e2] text-[#6b645c]"
                }`}
              >
                {STATUS_LABEL[theme.status] ?? theme.status}
              </span>
              <span className="font-mono text-[11px] text-muted">v{theme.version}</span>
              <div className="flex items-center gap-3 font-mono text-[11px] text-muted sm:justify-end">
                <span className="inline-flex items-center gap-1">
                  <DownloadIcon className="h-3 w-3" />
                  {theme.downloads}
                </span>
                <span className="inline-flex items-center gap-1">
                  <HeartIcon className="h-3 w-3" />
                  {theme.favorites}
                </span>
              </div>
              <div className="sm:text-right">
                <Link
                  href={`/admin/themes/${theme.id}/edit`}
                  className="inline-block border border-line px-3 py-1 text-[11px] text-accent transition hover:border-rule hover:bg-accent-soft"
                >
                  编辑
                </Link>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="mt-6 border-t border-line pt-4 font-mono text-[11px] text-muted">
        共 {themes.length} 个主题 · 已发布 {published} · 草稿 {drafts} · 总下载{" "}
        {totalDownloads} 次
      </p>
    </div>
  );
}

function AdminStat({
  label,
  value,
  tone = "default",
  mono = false,
}: {
  label: string;
  value: number;
  tone?: "default" | "accent" | "warm";
  mono?: boolean;
}) {
  const toneClass =
    tone === "accent"
      ? "text-accent-strong"
      : tone === "warm"
        ? "text-[#8a6423]"
        : "text-foreground";
  return (
    <div className="border-r border-line px-5 py-5 last:border-r-0">
      <p className="eyebrow">{label}</p>
      <p
        className={`display mt-2 text-4xl font-bold leading-none ${toneClass} ${
          mono ? "font-mono text-3xl" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
