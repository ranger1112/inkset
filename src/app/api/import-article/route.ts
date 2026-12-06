import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { checkImportAllowed } from "@/lib/auth/rate-limits";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { formatZodError, themeInputSchema, SLUG_REGEX } from "@/lib/theme-schema";
import { extractArticleMeta, extractThemeTokens } from "@/lib/theme-extract";
import { fetchWechatArticle } from "@/lib/wechat-article";

export const dynamic = "force-dynamic";

const FETCH_TIMEOUT_NOTE = "抓取与解析只支持公众号文章页，不保存原文内容。";

function slugFromTitle(title: string, fallbackSeed: string) {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  if (SLUG_REGEX.test(ascii) && ascii.length >= 2) return ascii;
  return `imported-${fallbackSeed}`;
}

/**
 * 从公众号文章提取排版风格。
 *
 * 对所有登录用户开放（不要求邮箱已验证）——提取本身是只读操作，
 * 真正对外发布要走「提交审核」，那里才校验邮箱。
 *
 * 该接口会触发对外抓取，因此按用户配额限流；限流键用 userId
 * 而不是 IP：登录后一定拿得到，也不受 TRUST_PROXY 影响。
 */
export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const limitError = await checkImportAllowed(guard.session.user.id);
  if (limitError) return limitError;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const url = bodyResult.value.url;
  if (typeof url !== "string" || !url.trim()) {
    return NextResponse.json({ error: "缺少文章链接" }, { status: 400 });
  }

  const fetched = await fetchWechatArticle(url);
  if (!fetched.ok) {
    return NextResponse.json(
      { error: fetched.error, note: FETCH_TIMEOUT_NOTE },
      { status: fetched.status },
    );
  }

  const tokens = extractThemeTokens(fetched.html);
  const meta = extractArticleMeta(fetched.html);
  const seed = String(Date.now()).slice(-6);

  const candidate = {
    schemaVersion: 1 as const,
    slug: slugFromTitle(meta.title, seed),
    name: (meta.title || "导入的主题").slice(0, 40),
    description:
      (meta.description || `从公众号文章提取的排版风格${meta.author ? `（${meta.author}）` : ""}`).slice(0, 200),
    platform: "wechat" as const,
    category: "other" as const,
    tags: ["导入"],
    license: "All Rights Reserved" as const,
    version: "1.0.0",
    price: 0,
    currency: "CNY" as const,
    tokens,
  };

  const parsed = themeInputSchema.safeParse(candidate);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "抽取结果未通过主题协议校验，可调整后再导入",
        details: formatZodError(parsed.error),
        tokens,
      },
      { status: 422 },
    );
  }

  return NextResponse.json({
    theme: parsed.data,
    source: { url: fetched.url, title: meta.title, author: meta.author },
    note: FETCH_TIMEOUT_NOTE,
  });
}
