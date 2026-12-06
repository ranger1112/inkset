import { NextResponse } from "next/server";
import { readStreamWithLimit } from "./body-limit";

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
    const bytes = await readStreamWithLimit(req.body, maxBytes);
    if (!bytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "请求体超过大小限制" },
          { status: 413 },
        ),
      };
    }
    raw = new TextDecoder().decode(bytes);
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "读取请求体失败" }, { status: 400 }),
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
