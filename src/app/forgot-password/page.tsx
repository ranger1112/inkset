"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
import { safeNextPath } from "@/lib/auth/email";

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"), "");
  const nextQuery = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";

  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [devResetUrl, setDevResetUrl] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setDevResetUrl("");

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next: next || undefined }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(
          typeof data.error === "string"
            ? data.error
            : response.status === 429
              ? "尝试次数过多，请稍后再试"
              : "发送失败，请稍后再试",
        );
        return;
      }

      setNotice("如果这个邮箱注册过，重置链接已经发出，请查收。");
      if (typeof data.devResetUrl === "string") {
        setDevResetUrl(data.devResetUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      eyebrow="Account · 找回密码"
      title="重置密码"
      description="输入注册邮箱，我们会发一条 30 分钟内有效的重置链接。"
      footer={
        <>
          想起来了？{" "}
          <Link href={`/login${nextQuery}`} className={secondaryLinkClass}>
            返回登录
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
            autoComplete="email"
            required
            className={inputClass}
          />
        </Field>
        <button
          type="submit"
          disabled={busy}
          className={primaryButtonClass}
        >
          {busy ? "发送中…" : "发送重置链接"}
        </button>
      </form>

      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {notice ? <NoticeBox>{notice}</NoticeBox> : null}
      {devResetUrl ? (
        <p className="mt-3 text-xs leading-5">
          <Link
            href={
              next
                ? `${devResetUrl}${devResetUrl.includes("?") ? "&" : "?"}next=${encodeURIComponent(next)}`
                : devResetUrl
            }
            className={secondaryLinkClass}
          >
            开发模式：直接打开重置链接
          </Link>
        </p>
      ) : null}
    </AuthCard>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
