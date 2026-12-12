"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  ErrorBox,
  Field,
  NoticeBox,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/auth/AuthCard";
import { notifyAuthChanged } from "@/components/SiteNav";
import { useFocusTrap } from "@/lib/use-focus-trap";

/** 需要账号时才弹出的登录框，不打断当前的匿名编辑状态。 */
export function LoginDialog({
  onClose,
  onSuccess,
  next,
  title = "登录后继续",
  description = "登录后可以跨设备保存草稿、保存自己的排版风格。",
}: {
  onClose: () => void;
  onSuccess?: () => void;
  /** 注册 / 找回密码绕一圈后要回到的站内路径。 */
  next?: string;
  title?: string;
  description?: string;
}) {
  const router = useRouter();
  const dialogRef = useFocusTrap<HTMLDivElement>(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [devVerifyUrl, setDevVerifyUrl] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setDevVerifyUrl("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, next }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data.code === "email_unverified") {
          setNotice("邮箱还没验证，已重新发送验证邮件，请查收。");
          if (typeof data.devVerifyUrl === "string") {
            setDevVerifyUrl(data.devVerifyUrl);
          }
          return;
        }
        setError(
          typeof data.error === "string"
            ? data.error
            : response.status === 429
              ? "尝试次数过多，请稍后再试"
              : "登录失败",
        );
        return;
      }

      notifyAuthChanged();
      setPassword("");
      onClose();
      if (onSuccess) onSuccess();
      else router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="登录"
      className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-5"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-sm border border-rule bg-card p-6 shadow-lift"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Account · 登录</p>
            <h2 className="display mt-2 text-xl font-bold">{title}</h2>
            <p className="mt-2 text-xs leading-5 text-muted">{description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭登录弹窗"
            className="shrink-0 text-lg leading-none text-muted transition hover:text-foreground"
          >
            ×
          </button>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-3">
          <Field label="邮箱">
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              data-autofocus
              required
              className={inputClass}
            />
          </Field>
          <Field label="密码">
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              className={inputClass}
            />
          </Field>
          <button type="submit" disabled={busy} className={primaryButtonClass}>
            {busy ? "登录中…" : "登录"}
          </button>
        </form>

        {error ? <ErrorBox>{error}</ErrorBox> : null}
        {notice ? <NoticeBox>{notice}</NoticeBox> : null}
        {devVerifyUrl ? (
          <p className="mt-3 text-xs leading-5">
            <Link href={devVerifyUrl} className={secondaryLinkClass}>
              开发模式：直接打开验证链接
            </Link>
          </p>
        ) : null}

        <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
          <Link
            href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            onClick={onClose}
            className={secondaryLinkClass}
          >
            注册账号
          </Link>
          <Link
            href={`/forgot-password${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            onClick={onClose}
            className={secondaryLinkClass}
          >
            忘记密码？
          </Link>
        </div>
      </div>
    </div>
  );
}
