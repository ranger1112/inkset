import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { readJsonObjectBody } from "@/lib/http";
import { getWeChatSyncState, syncWeChatDraft, SyncError, wechatSyncSchema } from "@/lib/wechat/sync";

export const dynamic = "force-dynamic";

const MAX_SYNC_BYTES = 8 * 1024 * 1024;

export async function GET(req: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;
  const draftId = new URL(req.url).searchParams.get("draftId")?.trim();
  if (!draftId) return NextResponse.json({ error: "缺少 draftId" }, { status: 400 });
  const sync = await getWeChatSyncState(guard.session.user.id, draftId);
  return NextResponse.json({ sync });
}

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;
  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const body = await readJsonObjectBody(req, MAX_SYNC_BYTES);
  if (!body.ok) return body.response;
  const parsed = wechatSyncSchema.safeParse(body.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "同步参数不合法", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const result = await syncWeChatDraft(guard.session.user.id, parsed.data);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SyncError) {
      return NextResponse.json(
        { error: error.message, code: error.code, ...(error.details ?? {}) },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: "同步失败，请稍后重试", code: "wechat_error" }, { status: 502 });
  }
}
