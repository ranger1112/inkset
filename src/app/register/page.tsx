"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  AuthCard,
  ErrorBox,
  Field,
  NoticeBox,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/auth/AuthCard";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [devVerifyUrl, setDevVerifyUrl] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setDevVerifyUrl("");

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name, password }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const details =
          data.details?.fieldErrors && typeof data.details.fieldErrors === "object"
            ? Object.values(data.details.fieldErrors as Record<string, string[]>)
                .flat()
                .join("；")
            : "";
        setError(
          details ||
            (typeof data.error === "string" ? data.error : "注册失败，请稍后再试"),
        );
        return;
      }

      setDone(true);
      setNotice("注册成功，验证邮件已发出。验证后即可登录。");
      if (typeof data.devVerifyUrl === "string") {
        setDevVerifyUrl(data.devVerifyUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      eyebrow="Account · 注册"
      title="开一个版样账户"
      description="注册后可以收藏主题、保存排版风格、投稿到画廊。邮箱验证后才能登录。"
      footer={
        <>
          已经有账号？{" "}
          <Link href="/login" className={secondaryLinkClass}>
            登录
          </Link>
        </>
      }
    >
      {done ? (
        <>
          {notice ? <NoticeBox>{notice}</NoticeBox> : null}
          {devVerifyUrl ? (
            <p className="mt-4 text-sm leading-6">
              <Link href={devVerifyUrl} className={secondaryLinkClass}>
                开发模式：直接打开验证链接
              </Link>
            </p>
          ) : null}
        </>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-3">
          <Field label="邮箱" hint="用来收验证邮件">
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              className={inputClass}
            />
          </Field>
          <Field label="名字" hint="显示在主题作者处">
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="nickname"
              maxLength={40}
              required
              className={inputClass}
            />
          </Field>
          <Field label="密码" hint="至少 8 位">
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
              className={inputClass}
            />
          </Field>

          <button
            type="submit"
            disabled={busy}
            className={primaryButtonClass}
          >
            {busy ? "注册中…" : "注册"}
          </button>
        </form>
      )}

      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </AuthCard>
  );
}
