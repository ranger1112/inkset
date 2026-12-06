import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { resetPasswordSchema } from "@/lib/auth/email";
import { hashPassword } from "@/lib/auth/password";
import {
  checkTokenAttempt,
  recordTokenFailure,
  recordTokenSuccess,
} from "@/lib/auth/rate-limits";
import {
  SESSION_COOKIE,
  createSession,
  revokeAllSessions,
  sessionCookieOptions,
} from "@/lib/auth/session";
import { consumeAuthToken } from "@/lib/auth/token-issuance";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { getClientKey } from "@/lib/request-identity";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const limitError = await checkTokenAttempt(req);
  if (limitError) return limitError;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = resetPasswordSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "重置信息不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const consumed = await consumeAuthToken(parsed.data.token, "reset_password");
  if (!consumed.ok) {
    await recordTokenFailure(req);
    return NextResponse.json({ error: "链接无效或已过期" }, { status: 400 });
  }

  await recordTokenSuccess(req);

  const passwordHash = await hashPassword(parsed.data.password);

  // 重置密码等于证明邮箱控制权，同时视作已验证
  const user = await prisma.user.update({
    where: { id: consumed.userId },
    data: { passwordHash, emailVerifiedAt: new Date() },
    select: { id: true, email: true, name: true, role: true },
  });

  // 吊销全部旧会话后新建一个，实现自动登录
  await revokeAllSessions(user.id);
  const session = await createSession(user.id, {
    ip: getClientKey(req),
    userAgent: req.headers.get("user-agent"),
  });

  const response = NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });

  response.cookies.set(SESSION_COOKIE, session.token, {
    ...sessionCookieOptions(),
    expires: session.expiresAt,
  });

  return response;
}
