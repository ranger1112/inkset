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

function RegisterForm() {
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"), "");
  const nextQuery = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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

    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      setBusy(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name, password, next: next || undefined }),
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
          <Link href={`/login${nextQuery}`} className={secondaryLinkClass}>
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
          <p className="mt-4 text-sm leading-6">
            <Link href={`/login${nextQuery}`} className={secondaryLinkClass}>
              验证完成后去登录
            </Link>
          </p>
        </>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-3">
          <Field label="邮箱" hint="用来收验证邮件">
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              // 登录只认邮箱，所以这里就是浏览器密码管理器眼里的「用户名」。
              // 写成 email 会让 Chrome 把旁边的名字输入框误当成账号。
              autoComplete="username"
              required
              className={inputClass}
            />
          </Field>
          <Field label="名字" hint="显示在主题作者处">
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              maxLength={40}
              required
              className={inputClass}
            />
          </Field>
          <Field label="密码" hint="至少 8 位">
            <PasswordInput
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              show={showPassword}
              onToggle={() => setShowPassword((value) => !value)}
            />
          </Field>
          <Field label="确认密码" hint="再输一次">
            <PasswordInput
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              show={showPassword}
              onToggle={() => setShowPassword((value) => !value)}
            />
          </Field>
          {confirmPassword && password !== confirmPassword ? (
            <p className="text-xs text-red-600">两次输入的密码不一致</p>
          ) : null}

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

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}

/** 带「显示 / 隐藏」切换的密码输入框 */
function PasswordInput({
  value,
  onChange,
  autoComplete,
  show,
  onToggle,
}: {
  value: string;
  onChange: (next: string) => void;
  autoComplete: string;
  show: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        minLength={8}
        required
        className={`${inputClass} pr-14`}
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={show ? "隐藏密码" : "显示密码"}
        className="absolute right-0 top-0 inline-flex h-11 items-center px-3 text-xs text-muted transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {show ? "隐藏" : "显示"}
      </button>
    </div>
  );
}
