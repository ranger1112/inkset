import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { debugUrl } from "@/lib/auth/debug";
import { loginSchema } from "@/lib/auth/email";
import { DUMMY_PASSWORD_HASH, verifyPassword, hashPassword, needsRehash } from "@/lib/auth/password";
import {
  checkLoginAllowed,
  rateLimitedResponse,
  recordLoginFailure,
  recordLoginSuccess,
} from "@/lib/auth/rate-limits";
import {
  GUEST_COOKIE,
  SESSION_COOKIE,
  createSession,
  guestCookieOptions,
  readGuestId,
  sessionCookieOptions,
} from "@/lib/auth/session";
import { issueAuthToken } from "@/lib/auth/token-issuance";
import { mergeGuestFavorites } from "@/lib/favorites";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { getClientKey } from "@/lib/request-identity";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = loginSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "邮箱或密码不正确" },
      { status: 401 },
    );
  }

  const { email, password } = parsed.data;

  const limitError = checkLoginAllowed(req, email);
  if (limitError) return limitError;

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      passwordHash: true,
      emailVerifiedAt: true,
    },
  });

  // 用户不存在或没有密码时也跑一次等耗时的验证，避免时间侧信道
  const storedHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  const passwordOk = await verifyPassword(password, storedHash);

  if (!user || !user.email || !user.passwordHash || !passwordOk) {
    const decision = recordLoginFailure(req, email);
    if (!decision.ipAllowed || !decision.emailAllowed) {
      const retryAfter = decision.decisions.find((item) => !item.allowed);
      if (retryAfter && !retryAfter.allowed) {
        return rateLimitedResponse(retryAfter.retryAfterMs);
      }
    }
    return NextResponse.json({ error: "邮箱或密码不正确" }, { status: 401 });
  }

  // 密码正确但邮箱未验证：不能登录。
  // 只在没有未过期令牌时补发一封——每次都重发会让用户正在用的链接失效。
  if (!user.emailVerifiedAt) {
    const pending = await prisma.authToken.findFirst({
      where: {
        userId: user.id,
        purpose: "verify_email",
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    const issued = pending
      ? null
      : await issueAuthToken(user.id, user.email, "verify_email");

    return NextResponse.json(
      {
        error: pending
          ? "邮箱还没验证，请查收之前那封验证邮件"
          : "邮箱还没验证，已重新发送验证邮件",
        code: "email_unverified",
        devVerifyUrl: issued ? debugUrl(issued.url) : undefined,
      },
      { status: 403 },
    );
  }

  recordLoginSuccess(req, email);

  // 旧参数哈希在登录成功后静默升级
  if (needsRehash(user.passwordHash)) {
    const upgraded = await hashPassword(password);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: upgraded },
    });
  }

  const guestId = await readGuestId();
  let mergedFavorites = 0;
  if (guestId) {
    mergedFavorites = await mergeGuestFavorites(user.id, guestId);
  }

  const session = await createSession(user.id, {
    ip: getClientKey(req),
    userAgent: req.headers.get("user-agent"),
  });

  const response = NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    mergedFavorites,
  });

  response.cookies.set(SESSION_COOKIE, session.token, {
    ...sessionCookieOptions(),
    expires: session.expiresAt,
  });

  if (guestId) {
    response.cookies.set(GUEST_COOKIE, "", { ...guestCookieOptions(), maxAge: 0 });
  }

  return response;
}

