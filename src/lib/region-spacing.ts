import { normalizeLength, parseBoxSpacing, scaleSpacingLength, withBoxSpacingEdge, type BoxSpacing } from "./box-spacing";
import type { ThemeTokens } from "./theme-schema";

export const SPACING_REGIONS = [
  { id: "paragraph", label: "正文段落" },
  { id: "h1", label: "H1 标题" },
  { id: "h2", label: "H2 标题" },
  { id: "h3", label: "H3 标题" },
  { id: "h4", label: "H4 标题" },
  { id: "h5", label: "H5 标题" },
  { id: "h6", label: "H6 标题" },
  { id: "codeBlock", label: "代码块" },
  { id: "blockquote", label: "引用" },
  { id: "list", label: "列表" },
  { id: "listItem", label: "列表项" },
  { id: "table", label: "表格" },
  { id: "hr", label: "分隔线" },
  { id: "image", label: "图片" },
  { id: "page", label: "页面" },
] as const;

export type SpacingRegion = typeof SPACING_REGIONS[number]["id"];

const ZERO_SPACING: BoxSpacing = { top: "0", right: "0", bottom: "0", left: "0" };
const BLOCK_SPACING: BoxSpacing = { ...ZERO_SPACING, top: "20px", bottom: "20px" };

function spacingValue(tokens: ThemeTokens, region: SpacingRegion): string | undefined {
  switch (region) {
    case "page":
      return tokens.page.padding;
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
      return tokens.headings[region].margin;
    default:
      return tokens[region].margin;
  }
}

function spacingFallback(region: SpacingRegion): BoxSpacing {
  return region === "codeBlock" || region === "table" ? BLOCK_SPACING : ZERO_SPACING;
}

/** 段落显示实际的 padding；其它区域显示自己的 margin，页面显示 padding。 */
export function getRegionSpacing(tokens: ThemeTokens, region: SpacingRegion): { top: string; bottom: string } {
  const { top, bottom } = parseBoxSpacing(spacingValue(tokens, region), spacingFallback(region));
  return region === "paragraph"
    ? { top: scaleSpacingLength(top, 0.5), bottom: scaleSpacingLength(bottom, 0.5) }
    : { top, bottom };
}

export function updateRegionSpacing(
  tokens: ThemeTokens,
  region: SpacingRegion,
  edge: "top" | "bottom",
  value: string,
): ThemeTokens {
  const normalized = normalizeLength(value);
  // 这两个区域最终使用 padding；仅拒绝新输入，不重写旧主题里的值。
  if ((region === "page" || region === "paragraph") &&
      (/^auto$/i.test(normalized) || parseFloat(normalized) < 0)) {
    return tokens;
  }
  const spacing = withBoxSpacingEdge(
    spacingValue(tokens, region),
    spacingFallback(region),
    edge,
    region === "paragraph" ? scaleSpacingLength(normalized, 2) : normalized,
  );
  switch (region) {
    case "page":
      return { ...tokens, page: { ...tokens.page, padding: spacing } };
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
      return {
        ...tokens,
        headings: { ...tokens.headings, [region]: { ...tokens.headings[region], margin: spacing } },
      };
    default:
      return { ...tokens, [region]: { ...tokens[region], margin: spacing } };
  }
}
