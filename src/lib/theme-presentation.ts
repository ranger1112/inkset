import { tokensSchema, type ThemeTokens } from "./theme-schema";
import { SAMPLE_TOKENS } from "./theme-defaults";
import type { PreviewTokens } from "./theme-preview";

/**
 * 从边框简写里提取颜色：`<width> solid|dashed|dotted <color>`。
 *
 * 不能简单取最后一段——颜色可能是 `rgb(1, 2, 3)` 这种带空格的写法。
 * `none` / `0` 表示没有边框，返回 null 让调用方走回退色。
 */
export function borderColorOf(border?: string | null): string | null {
  if (!border) return null;
  const value = border.trim();
  if (!value || value === "none" || value === "0") return null;
  const match = value.match(
    /^\d+(?:\.\d+)?(?:px|em|rem)\s+(?:solid|dashed|dotted)\s+(.+)$/i,
  );
  return match ? match[1].trim() : null;
}

/** 卡片主色：优先 H2 左边框色，其次链接色，最后回退到品牌朱砂红。 */
export function accentOf(tokens: ThemeTokens, fallback = "#d94426"): string {
  return (
    borderColorOf(tokens.headings.h2.borderLeft) ??
    tokens.link.color ??
    fallback
  );
}

/** 列表卡片的预览子集版本 */
export function accentOfPreview(
  preview: PreviewTokens,
  fallback = "#d94426",
): string {
  return (
    borderColorOf(preview.headings.h2.borderLeft) ??
    preview.link.color ??
    fallback
  );
}

/**
 * 把数据库里的 JSON tokens 安全地解析成 ThemeTokens。
 *
 * 卡片、详情页等展示路径都直接从 DB 读 tokens，历史记录或手工改库可能
 * 不符合当前 schema；解析失败时返回 null，由调用方退回默认样式，
 * 避免整页 TypeError。
 */
export function parseTokensSafe(raw: unknown): ThemeTokens {
  const result = tokensSchema.safeParse(raw);
  return result.success ? result.data : SAMPLE_TOKENS;
}
