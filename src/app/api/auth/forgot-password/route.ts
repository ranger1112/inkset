import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { debugTokensEnabled, debugUrl } from "@/lib/auth/debug";
import { forgotPasswordSchema, safeNextPath } from "@/lib/auth/email";
import { isMailerConfigured } from "@/lib/auth/mailer";
import { checkForgotAllowed } from "@/lib/auth/rate-limits";
import { issueAuthTokenDeferred } from "@/lib/auth/token-issuance";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = forgotPasswordSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json({ ok: true });
  }

  const { email } = parsed.data;
  const next = safeNextPath((bodyResult.value as { next?: unknown }).next, "");

  const limitError = await checkForgotAllowed(req, email);
  if (limitError) return limitError;

  // 生产环境没有发信能力时要明确报错，不要假装成功。
  // 调试模式（本地 / CI）有另一条取链接的通道，所以例外。
  if (process.env.NODE_ENV === "production" && !isMailerConfigured() && !debugTokensEnabled()) {
    return NextResponse.json(
      { error: "服务端还没有配置邮件服务，暂时无法找回密码" },
      { status: 503 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true },
  });

  // 恒返回成功：不泄露邮箱是否存在
  if (!user?.email) {
    return NextResponse.json({ ok: true });
  }

  // 不等待发信：真实邮箱和不存在邮箱的耗时必须一致，否则可枚举账号
  const issued = await issueAuthTokenDeferred(
    user.id,
    user.email,
    "reset_password",
    next || undefined,
  );

  return NextResponse.json({
    ok: true,
    devResetUrl: debugUrl(issued.url),
  });
}
