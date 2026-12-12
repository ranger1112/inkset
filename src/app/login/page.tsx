"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  AuthCard,
  ErrorBox,
  Field,
  NoticeBox,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/auth/AuthCard";
import { notifyAuthChanged } from "@/components/SiteNav";
import { safeNextPath } from "@/lib/auth/email";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"), "/");
  const nextQuery = next !== "/" ? `?next=${encodeURIComponent(next)}` : "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [devVerifyUrl, setDevVerifyUrl] = useState("");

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
        body: JSON.stringify({ email, password, next: next !== "/" ? next : undefined }),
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
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      eyebrow="Account · 登录"
      title="回到你的版样"
      description="登录后可以收藏主题、保存自己的排版风格、投稿到画廊。"
      footer={
        <>
          还没有账号？{" "}
          <Link href={`/register${nextQuery}`} className={secondaryLinkClass}>
            注册
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="mt-6 space-y-3">
        <Field label="邮箱">
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            // 账号就是邮箱：写成 username，Chrome 的密码管理器才会把
            // 这份凭据和注册时的那条对应起来
            autoComplete="username"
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

        <button
          type="submit"
          disabled={busy}
          className={primaryButtonClass}
        >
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

      <p className="mt-4 text-center text-xs text-muted">
        <Link href={`/forgot-password${nextQuery}`} className={secondaryLinkClass}>
          忘记密码？
        </Link>
      </p>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
