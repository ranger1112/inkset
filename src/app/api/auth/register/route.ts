import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { debugUrl } from "@/lib/auth/debug";
import { registerSchema } from "@/lib/auth/email";
import { hashPassword } from "@/lib/auth/password";
import { checkRegisterAllowed } from "@/lib/auth/rate-limits";
import { GUEST_COOKIE, guestCookieOptions, readGuestId } from "@/lib/auth/session";
import { issueAuthToken } from "@/lib/auth/token-issuance";
import { ensureHandle } from "@/lib/creators";
import { mergeGuestFavorites } from "@/lib/favorites";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const limitError = checkRegisterAllowed(req);
  if (limitError) return limitError;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = registerSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "注册信息不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { email, name, password } = parsed.data;
  const passwordHash = await hashPassword(password);

  let user;
  try {
    user = await prisma.user.create({
      data: { email, name, passwordHash },
      select: { id: true, email: true, name: true, role: true, handle: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "这个邮箱已经注册过了" }, { status: 409 });
    }
    throw error;
  }

  // 分配公开主页标识；失败不阻断注册，用户之后仍可在资料页拿到
  const handle = await ensureHandle(user.id, name);

  // 注册不建立会话：未验证邮箱不能登录
  const issued = await issueAuthToken(user.id, email, "verify_email");

  const guestId = await readGuestId();
  const mergedFavorites = guestId ? await mergeGuestFavorites(user.id, guestId) : 0;

  const response = NextResponse.json(
    {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        handle,
      },
      mergedFavorites,
      devVerifyUrl: debugUrl(issued.url),
    },
    { status: 201 },
  );

  if (guestId) {
    response.cookies.set(GUEST_COOKIE, "", { ...guestCookieOptions(), maxAge: 0 });
  }

  return response;
}
