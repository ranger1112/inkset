import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { changePasswordSchema } from "@/lib/auth/email";
import { requireUser } from "@/lib/auth/guard";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  checkChangePasswordAllowed,
  recordChangePasswordFailure,
  recordChangePasswordSuccess,
} from "@/lib/auth/rate-limits";
import { revokeOtherSessions } from "@/lib/auth/session";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = changePasswordSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "密码信息不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // 会话被偷后不能靠这里无限试当前密码，按用户限流
  const limitError = await checkChangePasswordAllowed(guard.session.user.id);
  if (limitError) return limitError;

  const user = await prisma.user.findUnique({
    where: { id: guard.session.user.id },
    select: { passwordHash: true },
  });

  if (!user?.passwordHash) {
    return NextResponse.json({ error: "账号还没有设置密码" }, { status: 400 });
  }

  const ok = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!ok) {
    await recordChangePasswordFailure(guard.session.user.id);
    return NextResponse.json({ error: "当前密码不正确" }, { status: 400 });
  }

  await recordChangePasswordSuccess(guard.session.user.id);

  const passwordHash = await hashPassword(parsed.data.newPassword);
  await prisma.user.update({
    where: { id: guard.session.user.id },
    data: { passwordHash },
  });

  // 保留当前会话，踢掉其它设备上的
  await revokeOtherSessions(guard.session.user.id, guard.session.sessionId);

  return NextResponse.json({ ok: true });
}
