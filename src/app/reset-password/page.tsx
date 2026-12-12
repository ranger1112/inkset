"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AuthCard,
  ErrorBox,
  Field,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/auth/AuthCard";
import { safeNextPath } from "@/lib/auth/email";

function ResetPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const next = safeNextPath(searchParams.get("next"), "");
  const nextQuery = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");

    if (password !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }

    setBusy(true);

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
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
          details || (typeof data.error === "string" ? data.error : "重置失败"),
        );
        return;
      }

      // 重置接口会直接建立会话；有回程参数就回到原来的文档。
      router.replace(next || "/account");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthCard
        eyebrow="Account · 重置密码"
        title="链接不完整"
        description="这条重置链接缺少令牌，请重新申请一封。"
        footer={
          <Link href={`/forgot-password${nextQuery}`} className={secondaryLinkClass}>
            重新申请
          </Link>
        }
      >
        <div className="mt-6" />
      </AuthCard>
    );
  }

  return (
    <AuthCard
      eyebrow="Account · 重置密码"
      title="设置新密码"
      description="重置成功后会自动登录，其它设备上的会话会失效。"
      footer={
        <Link href={`/login${nextQuery}`} className={secondaryLinkClass}>
          返回登录
        </Link>
      }
    >
      <form onSubmit={submit} className="mt-6 space-y-3">
        <Field label="新密码" hint="至少 8 位">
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
        <Field label="再输一次">
          <input
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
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
          {busy ? "保存中…" : "保存新密码"}
        </button>
      </form>

      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordInner />
    </Suspense>
  );
}
