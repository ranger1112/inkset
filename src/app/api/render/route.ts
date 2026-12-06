import { NextResponse } from "next/server";
import { requireJsonContentType } from "@/lib/auth/csrf";
import { getClientKey } from "@/lib/request-identity";
import { QuotaLimiter } from "@/lib/rate-limit";
import { readJsonObjectBody } from "@/lib/http";
import { renderMarkdown } from "@/lib/render";
import { formatZodError, tokensSchema } from "@/lib/theme-schema";

export const dynamic = "force-dynamic";

const MAX_RENDER_BYTES = 256 * 1024;

/**
 * 渲染接口的兜底限流。
 *
 * 排版页已改成客户端直出，这个接口只剩外部调用与 e2e 会打。
 * 拿不到可信 IP 时（`getClientKey` 返回 null）不按 IP 限流——
 * 共享桶会让任何人一次刷爆别人的配额，这是已知的取舍。
 */
const renderIpLimiter = new QuotaLimiter({
  namespace: "render-ip",
  maxFailures: 60,
  windowMs: 60_000,
  lockoutMs: 0,
});

export async function POST(req: Request) {
  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const ip = getClientKey(req);
  if (ip) {
    const decision = await renderIpLimiter.consume(`ip:${ip}`);
    if (!decision.allowed) {
      return NextResponse.json(
        { error: "渲染太频繁，请稍后再试" },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.max(1, Math.ceil(decision.retryAfterMs / 1000))),
          },
        },
      );
    }
  }

  const bodyResult = await readJsonObjectBody(req, MAX_RENDER_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const payload = bodyResult.value as {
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
