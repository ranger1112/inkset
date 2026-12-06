import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { verifyEmailSchema } from "@/lib/auth/email";
import {
  checkTokenAttempt,
  recordTokenFailure,
  recordTokenSuccess,
} from "@/lib/auth/rate-limits";
import { consumeAuthToken } from "@/lib/auth/token-issuance";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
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

  const parsed = verifyEmailSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json({ error: "链接无效或已过期" }, { status: 400 });
  }

  const consumed = await consumeAuthToken(parsed.data.token, "verify_email");
  if (!consumed.ok) {
    await recordTokenFailure(req);
    return NextResponse.json({ error: "链接无效或已过期" }, { status: 400 });
  }

  await recordTokenSuccess(req);

  await prisma.user.update({
    where: { id: consumed.userId },
    data: { emailVerifiedAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
