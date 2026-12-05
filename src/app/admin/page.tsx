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
          setAuthed(true);
          setTokenInput(saved);
          await loadThemes();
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
      setAuthed(true);
      await loadThemes();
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
        <div className="rounded-frame border border-line bg-card p-8 shadow-soft">
          <p className="text-sm text-muted">检查登录状态…</p>
          <div className="mt-5 space-y-3">
            <div className="skeleton h-4 w-2/3 rounded bg-line/60" />
            <div className="skeleton h-4 w-1/2 rounded bg-line/60" />
          </div>
        </div>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="mx-auto w-full max-w-md px-5 py-16">
        <div className="rounded-frame border border-line bg-card p-8 shadow-lift">
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-accent">
            Admin
          </p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">进入管理后台</h1>
          <p className="mt-2 text-sm leading-6 text-ink-soft">
            输入 <code className="rounded bg-[#f3efe6] px-1.5 py-0.5 font-mono text-xs">.env</code>{" "}
            里的 <code className="rounded bg-[#f3efe6] px-1.5 py-0.5 font-mono text-xs">ADMIN_TOKEN</code>。
            P0 阶段只有管理员能创建和发布主题。
          </p>
          <form onSubmit={login} className="mt-6 space-y-3">
            <input
              type="password"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              placeholder="ADMIN_TOKEN"
              autoComplete="current-password"
              className="h-11 w-full rounded-xl border border-line bg-background px-4 font-mono text-sm outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/10"
            />
            <button
              type="submit"
              disabled={busy || !tokenInput.trim()}
              className="h-11 w-full rounded-xl bg-accent text-sm font-semibold text-white shadow-soft transition hover:bg-accent-strong disabled:opacity-50"
            >
              {busy ? "验证中…" : "进入"}
            </button>
          </form>
          {error ? (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {error}
            </p>
          ) : null}
          <p className="mt-5 border-t border-line/70 pt-4 text-xs leading-5 text-muted">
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-accent">
            Admin
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">主题管理</h1>
          <p className="mt-2 text-sm text-ink-soft">
            官方主题、草稿和发布状态都在这里。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/themes/new"
            className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-accent-strong"
          >
            新建主题
          </Link>
          <button
            type="button"
            onClick={logout}
            className="rounded-xl border border-line bg-card px-4 py-2.5 text-sm text-ink-soft transition hover:border-accent hover:text-accent"
          >
            退出
          </button>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <AdminStat label="全部主题" value={themes.length} />
        <AdminStat label="已发布" value={published} tone="accent" />
        <AdminStat label="草稿" value={drafts} tone="warm" />
        <AdminStat label="总下载" value={totalDownloads} mono />
      </div>

      <div className="mt-6 overflow-hidden rounded-frame border border-line bg-card shadow-soft">
        <div className="hidden grid-cols-[1fr_130px_100px_130px_90px] gap-3 border-b border-line bg-background/50 px-5 py-3 text-xs font-medium text-muted sm:grid">
          <span>主题</span>
          <span>状态</span>
          <span>版本</span>
          <span className="text-right">数据</span>
          <span className="text-right">操作</span>
        </div>
        {themes.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <p className="text-sm text-muted">还没有主题。</p>
            <Link
              href="/admin/themes/new"
              className="mt-3 inline-block rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-strong"
            >
              新建第一个主题
            </Link>
          </div>
        ) : (
          themes.map((theme) => (
            <div
              key={theme.id}
              className="flex flex-col gap-3 border-b border-line px-5 py-4 transition last:border-b-0 hover:bg-background/40 sm:grid sm:grid-cols-[1fr_130px_100px_130px_90px] sm:items-center"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-black/10 shadow-sm"
                  style={{ background: theme.tokens?.page?.background ?? "#f4f1ea" }}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ background: theme.tokens?.link?.color ?? "#2f6f68" }}
                  />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium">{theme.name}</p>
                  <p className="mt-0.5 truncate font-mono text-xs text-muted">
                    /{theme.slug}
                  </p>
                </div>
              </div>
              <span
                className={`w-fit rounded-full px-2.5 py-1 text-xs ${
                  STATUS_STYLE[theme.status] ?? "bg-[#eee9e2] text-[#6b645c]"
                }`}
              >
                {STATUS_LABEL[theme.status] ?? theme.status}
              </span>
              <span className="font-mono text-xs text-muted">v{theme.version}</span>
              <div className="flex items-center gap-3 text-xs text-muted sm:justify-end">
                <span className="inline-flex items-center gap-1">
                  <DownloadIcon className="h-3.5 w-3.5" />
                  {theme.downloads}
                </span>
                <span className="inline-flex items-center gap-1">
                  <HeartIcon className="h-3.5 w-3.5" />
                  {theme.favorites}
                </span>
              </div>
              <div className="sm:text-right">
                <Link
                  href={`/admin/themes/${theme.id}/edit`}
                  className="inline-block rounded-lg border border-line px-3 py-1.5 text-xs text-accent transition hover:border-accent hover:bg-accent-soft"
                >
                  编辑
                </Link>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="mt-4 text-xs text-muted">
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
    <div className="rounded-2xl border border-line bg-card px-4 py-3.5 shadow-soft">
      <p className="text-[11px] text-muted">{label}</p>
      <p
        className={`mt-1 text-2xl font-semibold leading-none ${toneClass} ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
