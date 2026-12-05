"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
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
        throw new Error("令牌不正确，或者服务端没有配置 ADMIN_TOKEN");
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
      <div className="mx-auto max-w-md px-5 py-24 text-sm text-muted">
        检查登录状态…
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="mx-auto w-full max-w-md px-5 py-16">
        <div className="rounded-3xl border border-line bg-card p-8 shadow-sm">
          <p className="text-xs uppercase tracking-[0.25em] text-muted">Admin</p>
          <h1 className="mt-3 text-2xl font-bold">进入管理后台</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            输入 `.env` 里的 `ADMIN_TOKEN`。P0 阶段只有管理员能创建和发布主题。
          </p>
          <form onSubmit={login} className="mt-6 space-y-3">
            <input
              type="password"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              placeholder="ADMIN_TOKEN"
              className="h-11 w-full rounded-xl border border-line bg-background px-4 font-mono text-sm outline-none transition focus:border-accent"
            />
            <button
              type="submit"
              disabled={busy || !tokenInput.trim()}
              className="h-11 w-full rounded-xl bg-accent text-sm font-medium text-white transition hover:bg-[#28605a] disabled:opacity-50"
            >
              {busy ? "验证中…" : "进入"}
            </button>
          </form>
          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-muted">Admin</p>
          <h1 className="mt-2 text-3xl font-bold">主题管理</h1>
          <p className="mt-2 text-sm text-muted">
            官方主题、草稿和发布状态都在这里。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/themes/new"
            className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#28605a]"
          >
            新建主题
          </Link>
          <button
            type="button"
            onClick={logout}
            className="rounded-xl border border-line px-4 py-2.5 text-sm text-muted transition hover:border-accent hover:text-accent"
          >
            退出
          </button>
        </div>
      </div>

      {error ? (
        <p className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <div className="mt-8 overflow-hidden rounded-2xl border border-line bg-card">
        <div className="grid grid-cols-[1fr_120px_90px_100px] gap-3 border-b border-line px-5 py-3 text-xs text-muted">
          <span>主题</span>
          <span>状态</span>
          <span>版本</span>
          <span className="text-right">操作</span>
        </div>
        {themes.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-muted">
            还没有主题。先{" "}
            <Link href="/admin/themes/new" className="text-accent underline">
              新建一个
            </Link>
            。
          </div>
        ) : (
          themes.map((theme) => (
            <div
              key={theme.id}
              className="grid grid-cols-[1fr_120px_90px_100px] items-center gap-3 border-b border-line px-5 py-4 text-sm last:border-b-0"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{theme.name}</p>
                <p className="mt-0.5 truncate font-mono text-xs text-muted">
                  /{theme.slug}
                </p>
              </div>
              <span
                className={`w-fit rounded-full px-2.5 py-1 text-xs ${
                  STATUS_STYLE[theme.status] ?? "bg-[#eee9e2] text-[#6b645c]"
                }`}
              >
                {STATUS_LABEL[theme.status] ?? theme.status}
              </span>
              <span className="text-xs text-muted">v{theme.version}</span>
              <div className="text-right">
                <Link
                  href={`/admin/themes/${theme.id}/edit`}
                  className="text-xs text-accent underline"
                >
                  编辑
                </Link>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="mt-4 text-xs text-muted">
        共 {themes.length} 个主题 · 下载 {themes.reduce((sum, t) => sum + t.downloads, 0)} 次
      </p>
    </div>
  );
}
