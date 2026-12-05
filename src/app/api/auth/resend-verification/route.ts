import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { debugUrl } from "@/lib/auth/debug";
import { forgotPasswordSchema } from "@/lib/auth/email";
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

  const limitError = checkForgotAllowed(req, email);
  if (limitError) return limitError;

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerifiedAt: true },
  });

  // 恒返回成功：不泄露账号是否存在或是否已验证
  if (!user?.email || user.emailVerifiedAt) {
    return NextResponse.json({ ok: true });
  }

  // 同样不等待发信，避免与「邮箱不存在」形成时间差
  const issued = await issueAuthTokenDeferred(
    user.id,
    user.email,
    "verify_email",
  );

  return NextResponse.json({
    ok: true,
    devVerifyUrl: debugUrl(issued.url),
  });
}
