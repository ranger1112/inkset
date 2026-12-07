import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import {
  createVariant,
  listVariants,
  validateTokens,
  variantInputSchema,
} from "@/lib/variants";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const variants = await listVariants(guard.session.user.id);
  return NextResponse.json({ variants });
}

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = variantInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "风格数据不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // 二次校验：即使 schema 通过也要确认 tokens 符合协议白名单
  const tokenError = validateTokens(parsed.data.tokens);
  if (tokenError) return tokenError;

  const created = await createVariant(guard.session.user.id, parsed.data);
  if (!created.ok) {
    return NextResponse.json(
      { error: "风格数量已达上限，请先删除一些旧风格" },
      { status: 409 },
    );
  }

  return NextResponse.json({ id: created.id }, { status: 201 });
}
