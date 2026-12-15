import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { readJsonObjectBody } from "@/lib/http";
import { getWeChatConfig } from "@/lib/wechat/config";
import { editMockDraft } from "@/lib/wechat/mock";

export const dynamic = "force-dynamic";

/** 只在 WECHAT_MOCK=1 时存在，用来模拟作者在微信后台修改草稿。 */
export async function POST(req: Request) {
  const config = getWeChatConfig();
  if (!config.mock) return NextResponse.json({ error: "未开启模拟模式" }, { status: 404 });
  const originError = sameOriginError(req.headers);
  if (originError) return originError;
  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;
  const guard = await requireUser();
  if (!guard.ok) return guard.response;
  const body = await readJsonObjectBody(req, 64 * 1024);
  if (!body.ok) return body.response;
  const payload = body.value as { mediaId?: unknown; title?: unknown; digest?: unknown };
  if (typeof payload.mediaId !== "string") {
    return NextResponse.json({ error: "缺少 mediaId" }, { status: 400 });
  }
  const changed = editMockDraft(payload.mediaId, {
    ...(typeof payload.title === "string" ? { title: payload.title.slice(0, 32) } : {}),
    ...(typeof payload.digest === "string" ? { digest: payload.digest.slice(0, 120) } : {}),
  });
  return NextResponse.json({ ok: changed }, { status: changed ? 200 : 404 });
}
