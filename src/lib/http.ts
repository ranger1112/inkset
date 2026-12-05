import { NextResponse } from "next/server";

// README 承诺的主题 JSON 上限
export const MAX_THEME_JSON_BYTES = 64 * 1024;

type JsonObjectResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; response: NextResponse };

export async function readJsonObjectBody(
  req: Request,
  maxBytes: number,
): Promise<JsonObjectResult> {
  // 先看声明的 Content-Length，超限直接拒绝，避免把大 body 整个读进内存
  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体超过大小限制" },
        { status: 413 },
      ),
    };
  }

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "读取请求体失败" }, { status: 400 }),
    };
  }

  // 未声明 Content-Length（分块传输）时，读完再兜一次
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体超过大小限制" },
        { status: 413 },
      ),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体不是合法 JSON" },
        { status: 400 },
      ),
    };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体必须是 JSON 对象" },
        { status: 400 },
      ),
    };
  }

  return { ok: true, value: parsed as Record<string, unknown> };
}
