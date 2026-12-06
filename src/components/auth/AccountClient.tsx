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

/** 投稿表单的字段。slug 从名字生成，用户仍可改 */
type SubmitDraft = {
  variantId: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  tags: string;
  license: string;
};

/** 中文名转不出有意义 slug 时返回空串，由调用方回退到 id 后缀 */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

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

  // 投稿弹窗
  const [submitDraft, setSubmitDraft] = useState<SubmitDraft | null>(null);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");

  function openSubmitDialog(item: VariantItem) {
    setSubmitError("");
    setSubmitDraft({
      variantId: item.id,
      name: item.name,
      slug: slugify(item.name) || `variant-${item.id.slice(-6)}`,
      description: `基于 ${item.baseSlug} 微调的排版风格。`,
      category: "other",
      tags: "微调",
      license: "CC-BY-4.0",
    });
  }

  /** 从风格投稿：先取 tokens，再按主题协议创建草稿 */
  async function submitVariant() {
    if (!submitDraft) return;
    setSubmitBusy(true);
    setSubmitError("");

    try {
      // tokens 不在列表里随首屏下发，按需取
      const variantResponse = await fetch(`/api/variants/${submitDraft.variantId}`, {
        credentials: "same-origin",
      });
      const variantData = await variantResponse.json().catch(() => ({}));
      if (!variantResponse.ok) {
        setSubmitError(
          typeof variantData.error === "string" ? variantData.error : "读取风格失败",
        );
        return;
      }

      const tags = submitDraft.tags
        .split(/[,，\s]+/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 5);

      const response = await fetch("/api/workspace/themes", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: 1,
          slug: submitDraft.slug.trim(),
          name: submitDraft.name.trim(),
          description: submitDraft.description.trim(),
          platform: "wechat",
          category: submitDraft.category || undefined,
          tags: tags.length > 0 ? tags : ["微调"],
          license: submitDraft.license,
          version: "1.0.0",
          price: 0,
          currency: "CNY",
          tokens: variantData.variant?.tokens,
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const details =
          data.details?.fieldErrors && typeof data.details.fieldErrors === "object"
            ? Object.values(data.details.fieldErrors as Record<string, string[]>)
                .flat()
                .join("；")
            : "";
        setSubmitError(
          details || (typeof data.error === "string" ? data.error : "投稿失败"),
        );
        return;
      }

      setSubmitDraft(null);
      notifyAuthChanged();
      // 直接进编辑器：草稿创建后还要补名字、标签、分类才能提交审核
      const createdId = data.theme?.id;
      router.push(createdId ? `/workspace/${createdId}/edit` : "/workspace");
      router.refresh();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitBusy(false);
    }
  }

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
          {/* 所有登录用户都能进投稿工作台：投稿本身就是晋升 creator 的入口，
              只对 creator 开放会形成「鸡生蛋」死锁 */}
          {user.role === "admin" ? (
            <Link
              href="/admin"
              className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              进入后台
            </Link>
          ) : null}
          <Link
            href="/drafts"
            className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            我的草稿
          </Link>
          <Link
            href="/workspace"
            className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            我的投稿
          </Link>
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
          在主题排版页微调后保存，就会出现在这里；点「投稿」可以公开到画廊。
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
                    onClick={() => openSubmitDialog(item)}
                    className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-accent hover:text-accent"
                  >
                    投稿
                  </button>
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
                  href={`/typeset/${item.slug}`}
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

      {submitDraft ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="投稿到画廊"
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-foreground/40 p-5"
        >
          <div className="w-full max-w-md border border-rule bg-card p-6 shadow-lift">
            <p className="eyebrow">投稿到画廊</p>
            <h2 className="display mt-2 text-xl font-bold">
              把这个风格公开出去
            </h2>
            <p className="mt-2 text-xs leading-5 text-muted">
              提交后进入审核队列，管理员通过后才会出现在画廊。
            </p>

            {!user.emailVerified ? (
              <p className="mt-4 border border-[#dcc3a0] bg-[#faf1e3] px-3 py-2 text-xs leading-5 text-[#8a6423]">
                投稿前需要先验证邮箱。去{" "}
                <Link href="/account" className="underline underline-offset-4">
                  重新发送验证邮件
                </Link>
                。
              </p>
            ) : null}

            <div className="mt-4 space-y-3">
              <Field label="名称">
                <input
                  type="text"
                  value={submitDraft.name}
                  onChange={(event) =>
                    setSubmitDraft({ ...submitDraft, name: event.target.value })
                  }
                  maxLength={40}
                  className={inputClass}
                />
              </Field>
              <Field label="slug" hint="小写字母、数字、连字符">
                <input
                  type="text"
                  value={submitDraft.slug}
                  onChange={(event) =>
                    setSubmitDraft({ ...submitDraft, slug: event.target.value })
                  }
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <Field label="一句话描述">
                <input
                  type="text"
                  value={submitDraft.description}
                  onChange={(event) =>
                    setSubmitDraft({
                      ...submitDraft,
                      description: event.target.value,
                    })
                  }
                  maxLength={200}
                  className={inputClass}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="分类">
                  <select
                    value={submitDraft.category}
                    onChange={(event) =>
                      setSubmitDraft({
                        ...submitDraft,
                        category: event.target.value,
                      })
                    }
                    className={inputClass}
                  >
                    <option value="minimal">极简</option>
                    <option value="tech">技术</option>
                    <option value="magazine">杂志</option>
                    <option value="warm">暖色</option>
                    <option value="dark">暗色</option>
                    <option value="other">其他</option>
                  </select>
                </Field>
                <Field label="许可证">
                  <select
                    value={submitDraft.license}
                    onChange={(event) =>
                      setSubmitDraft({
                        ...submitDraft,
                        license: event.target.value,
                      })
                    }
                    className={inputClass}
                  >
                    <option value="MIT">MIT</option>
                    <option value="CC-BY-4.0">CC-BY-4.0</option>
                    <option value="CC0-1.0">CC0-1.0</option>
                    <option value="All Rights Reserved">All Rights Reserved</option>
                  </select>
                </Field>
              </div>
              <Field label="标签" hint="逗号分隔，最多 5 个">
                <input
                  type="text"
                  value={submitDraft.tags}
                  onChange={(event) =>
                    setSubmitDraft({ ...submitDraft, tags: event.target.value })
                  }
                  className={inputClass}
                />
              </Field>
            </div>

            {submitError ? <ErrorBox>{submitError}</ErrorBox> : null}

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={submitVariant}
                disabled={submitBusy || !user.emailVerified}
                className={`${primaryButtonClass} flex-1`}
              >
                {submitBusy ? "提交中…" : "创建草稿并去编辑"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubmitDraft(null);
                  setSubmitError("");
                }}
                className="h-11 border border-line px-4 text-sm text-ink-soft transition hover:border-rule hover:text-foreground"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
