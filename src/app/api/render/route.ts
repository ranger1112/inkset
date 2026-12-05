import { NextResponse } from "next/server";
import { renderMarkdown } from "@/lib/render";
import { formatZodError, tokensSchema } from "@/lib/theme-schema";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }

  // JSON 可能是 null / 数组 / 字符串，先确认是对象再读字段
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "请求体必须是 JSON 对象" }, { status: 400 });
  }

  const payload = body as {
    markdown?: unknown;
    tokens?: unknown;
    breaks?: unknown;
  };

  const markdown = String(payload.markdown ?? "");
  if (markdown.length > 200_000) {
    return NextResponse.json({ error: "Markdown 太长" }, { status: 413 });
  }

  const parsed = tokensSchema.safeParse(payload.tokens);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "主题 tokens 不合法", details: formatZodError(parsed.error) },
      { status: 400 },
    );
  }

  try {
    const html = renderMarkdown(markdown, parsed.data, {
      mode: "wechat",
      breaks: payload.breaks !== false,
    });
    return NextResponse.json({ html });
  } catch {
    // marked 在极端嵌套输入上可能抛错，保证客户端始终拿到 JSON
    return NextResponse.json({ error: "渲染失败" }, { status: 500 });
  }
}
