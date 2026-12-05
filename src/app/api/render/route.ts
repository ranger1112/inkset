import { NextResponse } from "next/server";
import { renderMarkdown } from "@/lib/render";
import { formatZodError, tokensSchema } from "@/lib/theme-schema";

export async function POST(req: Request) {
  let body: { markdown?: string; tokens?: unknown; breaks?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }

  const markdown = String(body.markdown ?? "");
  if (markdown.length > 200_000) {
    return NextResponse.json({ error: "Markdown 太长" }, { status: 413 });
  }

  const parsed = tokensSchema.safeParse(body.tokens);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "主题 tokens 不合法", details: formatZodError(parsed.error) },
      { status: 400 },
    );
  }

  const html = renderMarkdown(markdown, parsed.data, {
    mode: "wechat",
    breaks: body.breaks !== false,
  });

  return NextResponse.json({ html });
}
