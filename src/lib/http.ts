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
  const raw = await req.text();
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
