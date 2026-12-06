"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { notifyAuthChanged } from "@/components/SiteNav";
import type { PublicUser } from "@/lib/auth/session";
import {
  ErrorBox,
  Field,
  NoticeBox,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "./AuthCard";

type FavoriteItem = { slug: string; name: string; description: string };
type VariantItem = {
  id: string;
  name: string;
  baseSlug: string;
  updatedAt: string;
};

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export function AccountClient({
  user,
  favorites,
  variants,
}: {
  user: PublicUser;
  favorites: FavoriteItem[];
  variants: VariantItem[];
}) {
  const router = useRouter();

  const [name, setName] = useState(user.name);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState("");
  const [nameNotice, setNameNotice] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  const [logoutBusy, setLogoutBusy] = useState(false);
  const [variantError, setVariantError] = useState("");

  async function removeVariant(id: string) {
    setVariantError("");
    try {
      const response = await fetch(`/api/variants/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setVariantError(
          typeof data.error === "string" ? data.error : "删除失败",
        );
        return;
      }
      router.refresh();
    } catch (error) {
      setVariantError(error instanceof Error ? error.message : String(error));
    }
  }

  async function saveName(event: FormEvent) {
    event.preventDefault();
    setNameBusy(true);
    setNameError("");
    setNameNotice("");

    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setNameError(typeof data.error === "string" ? data.error : "保存失败");
        return;
      }

      setNameNotice("名字已更新");
      notifyAuthChanged();
      router.refresh();
    } catch (err) {
      setNameError(err instanceof Error ? err.message : String(err));
    } finally {
      setNameBusy(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordError("");
    setPasswordNotice("");

    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setPasswordError(typeof data.error === "string" ? data.error : "修改失败");
        return;
      }

      setPasswordNotice("密码已更新，其它设备上的会话已失效");
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : String(err));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function logout() {
    setLogoutBusy(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      notifyAuthChanged();
      router.replace("/");
      router.refresh();
    } finally {
      setLogoutBusy(false);
    }
  }

  return (
    <div className="w-full px-6 pb-20 pt-10 sm:px-10 lg:px-16">
      <header className="border-b-2 border-rule pb-6">
        <div className="flex items-center gap-3">
          <span className="eyebrow">Account · 我的账号</span>
          <span className="h-px flex-1 bg-line" />
          {user.role === "admin" || user.role === "creator" ? (
            <Link
              href={user.role === "admin" ? "/admin" : "/workspace"}
              className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {user.role === "admin" ? "进入后台" : "我的投稿"}
            </Link>
          ) : null}
          <button
            type="button"
            onClick={logout}
            disabled={logoutBusy}
            className="inline-flex min-h-11 items-center text-xs text-muted transition hover:text-foreground disabled:opacity-50"
          >
            {logoutBusy ? "退出中…" : "退出登录"}
          </button>
        </div>
        <h1 className="display mt-4 text-[clamp(1.9rem,5vw,2.4rem)] font-bold leading-[1.15] tracking-tight">
          {user.name}
        </h1>
        <p className="mt-3 max-w-prose text-sm leading-6 text-ink-soft">
          {user.email}
          {user.role === "admin" ? (
            <span className="ml-2 border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">
              管理员
            </span>
          ) : null}
        </p>
      </header>

      <section className="mt-10">
        <h2 className="text-sm font-semibold">资料</h2>
        <form onSubmit={saveName} className="mt-4 max-w-sm space-y-3">
          <Field label="名字" hint="显示在主题作者处">
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              required
              className={inputClass}
            />
          </Field>
          <button
            type="submit"
            disabled={nameBusy || name === user.name}
            className={`${primaryButtonClass} w-auto px-5`}
          >
            {nameBusy ? "保存中…" : "保存"}
          </button>
        </form>
        {nameError ? <ErrorBox>{nameError}</ErrorBox> : null}
        {nameNotice ? <NoticeBox>{nameNotice}</NoticeBox> : null}
      </section>

      <section className="mt-12 border-t border-line pt-8">
        <h2 className="text-sm font-semibold">密码</h2>
        <p className="mt-2 text-xs leading-5 text-muted">
          修改后其它设备上的登录会立即失效，当前会话保留。
        </p>
        <form onSubmit={savePassword} className="mt-4 max-w-sm space-y-3">
          <Field label="当前密码">
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
              className={inputClass}
            />
          </Field>
          <Field label="新密码" hint="至少 8 位">
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
              className={inputClass}
            />
          </Field>
          <button
            type="submit"
            disabled={passwordBusy}
            className={`${primaryButtonClass} w-auto px-5`}
          >
            {passwordBusy ? "修改中…" : "修改密码"}
          </button>
        </form>
        {passwordError ? <ErrorBox>{passwordError}</ErrorBox> : null}
        {passwordNotice ? <NoticeBox>{passwordNotice}</NoticeBox> : null}
      </section>

      <section className="mt-12 border-t border-line pt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">我的风格</h2>
          <span className="eyebrow">{variants.length} 个</span>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted">
          在主题详情点「使用排版」微调后保存，就会出现在这里。
        </p>

        {variants.length === 0 ? (
          <p className="mt-4 border border-dashed border-line-strong px-5 py-10 text-center text-sm text-muted">
            还没有保存过风格。去{" "}
            <Link href="/" className={secondaryLinkClass}>
              画廊
            </Link>{" "}
            挑一套主题开始调。
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {variants.map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-4 py-4">
                <span className="min-w-0">
                  <span className="display block truncate text-base font-bold">
                    {item.name}
                  </span>
                  <span className="mt-1 block font-mono text-[11px] text-muted">
                    基于 /{item.baseSlug} · {formatDate(item.updatedAt)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/typeset/${item.baseSlug}?variant=${item.id}`}
                    className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    继续编辑
                  </Link>
                  <button
                    type="button"
                    onClick={() => removeVariant(item.id)}
                    className="inline-flex min-h-11 items-center px-2 text-xs text-muted transition hover:text-red-600"
                  >
                    删除
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {variantError ? <ErrorBox>{variantError}</ErrorBox> : null}
      </section>

      <section className="mt-12 border-t border-line pt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">我的收藏</h2>
          <span className="flex items-center gap-3">
            <span className="eyebrow">{favorites.length} 项</span>
            {favorites.length > 0 ? (
              <Link href="/favorites" className={secondaryLinkClass}>
                全部
              </Link>
            ) : null}
          </span>
        </div>

        {favorites.length === 0 ? (
          <p className="mt-4 border border-dashed border-line-strong px-5 py-10 text-center text-sm text-muted">
            还没有收藏。去{" "}
            <Link href="/" className={secondaryLinkClass}>
              画廊
            </Link>{" "}
            挑一套顺眼的。
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {favorites.map((item) => (
              <li key={item.slug}>
                <Link
                  href={`/themes/${item.slug}`}
                  className="flex items-baseline justify-between gap-4 py-4 transition hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span>
                    <span className="display text-base font-bold">{item.name}</span>
                    <span className="mt-1 line-clamp-2 block max-w-prose text-xs leading-5 text-muted">
                      {item.description}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-muted">/{item.slug}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
