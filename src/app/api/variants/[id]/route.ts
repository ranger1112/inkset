import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import {
  deleteVariant,
  getVariant,
  updateVariant,
  validateTokens,
  variantInputSchema,
} from "@/lib/variants";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const variant = await getVariant(guard.session.user.id, id);
  if (!variant) {
    return NextResponse.json({ error: "风格不存在" }, { status: 404 });
  }

  return NextResponse.json({
    variant: {
      id: variant.id,
      name: variant.name,
      baseSlug: variant.baseSlug,
      tokens: variant.tokens,
      createdAt: variant.createdAt,
      updatedAt: variant.updatedAt,
    },
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = variantInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "风格数据不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const tokenError = validateTokens(parsed.data.tokens);
  if (tokenError) return tokenError;

  const result = await updateVariant(guard.session.user.id, id, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: "风格不存在" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const result = await deleteVariant(guard.session.user.id, id);
  if (!result.ok) {
    return NextResponse.json({ error: "风格不存在" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
