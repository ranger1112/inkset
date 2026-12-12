"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AuthCard,
  ErrorBox,
  NoticeBox,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/auth/AuthCard";
import { safeNextPath } from "@/lib/auth/email";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const next = safeNextPath(searchParams.get("next"), "");
  const loginHref = next && next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login";

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function confirm() {
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "验证失败");
        return;
      }

      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthCard
        eyebrow="Account · 邮箱验证"
        title="链接不完整"
        description="这条验证链接缺少令牌，请从邮件里重新打开。"
        footer={
          <Link href={loginHref} className={secondaryLinkClass}>
            前往登录
          </Link>
        }
      >
        <div className="mt-6" />
      </AuthCard>
    );
  }

  return (
    <AuthCard
      eyebrow="Account · 邮箱验证"
      title={done ? "邮箱已验证" : "确认邮箱"}
      description={
        done
          ? "验证完成，现在可以登录了。"
          : "点下面的按钮完成验证。我们不会因为邮件客户端预加载而自动消费这条链接。"
      }
      footer={
        done ? (
          <Link href={loginHref} className={secondaryLinkClass}>
            去登录
          </Link>
        ) : undefined
      }
    >
      {done ? <NoticeBox>验证成功 ✓</NoticeBox> : null}

      {!done ? (
        <button
          type="button"
          onClick={confirm}
          disabled={busy}
          className={`${primaryButtonClass} mt-6`}
        >
          {busy ? "验证中…" : "确认验证"}
        </button>
      ) : null}

      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailInner />
    </Suspense>
  );
}
