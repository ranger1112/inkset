import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import {
  MAX_DRAFT_BODY_BYTES,
  createDraft,
  draftInputSchema,
  listDrafts,
} from "@/lib/drafts";
import { readJsonObjectBody } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const drafts = await listDrafts(guard.session.user.id);
  return NextResponse.json({ drafts });
}

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const bodyResult = await readJsonObjectBody(req, MAX_DRAFT_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = draftInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "草稿数据不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const created = await createDraft(guard.session.user.id, parsed.data);
  if (!created.ok) {
    return NextResponse.json(
      { error: "草稿数量已达上限，请先删除一些旧草稿" },
      { status: 409 },
    );
  }

  return NextResponse.json({ id: created.id }, { status: 201 });
}
