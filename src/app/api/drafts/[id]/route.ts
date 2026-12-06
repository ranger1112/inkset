import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import {
  MAX_DRAFT_BODY_BYTES,
  deleteDraft,
  draftPatchSchema,
  getDraft,
  updateDraft,
} from "@/lib/drafts";
import { readJsonObjectBody } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const draft = await getDraft(guard.session.user.id, id);
  if (!draft) {
    return NextResponse.json({ error: "草稿不存在" }, { status: 404 });
  }

  return NextResponse.json({ draft });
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
  const bodyResult = await readJsonObjectBody(req, MAX_DRAFT_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = draftPatchSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "草稿数据不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const result = await updateDraft(guard.session.user.id, id, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: "草稿不存在" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, updatedAt: result.updatedAt });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  // DELETE 通常没有请求体，只做同源校验，不要求 JSON Content-Type
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const result = await deleteDraft(guard.session.user.id, id);
  if (!result.ok) {
    return NextResponse.json({ error: "草稿不存在" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
