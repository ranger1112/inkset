import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { profileSchema } from "@/lib/auth/email";
import { requireUser } from "@/lib/auth/guard";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = profileSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "资料不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const updated = await prisma.user.update({
    where: { id: guard.session.user.id },
    data: { name: parsed.data.name },
    select: {
      id: true,
      email: true,
      name: true,
      avatar: true,
      role: true,
      emailVerifiedAt: true,
    },
  });

  return NextResponse.json({
    user: {
      id: updated.id,
      email: updated.email,
      name: updated.name,
      avatar: updated.avatar,
      role: updated.role,
      emailVerified: updated.emailVerifiedAt !== null,
    },
  });
}
