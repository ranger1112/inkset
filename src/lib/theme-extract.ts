import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import {
  FONT_STACKS,
  type ThemeTokens,
} from "./theme-schema";

// —— 颜色 / 长度归一化 ——

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  olive: "#808000",
  navy: "#000080",
  purple: "#800080",
  teal: "#008080",
  orange: "#ffa500",
  transparent: "transparent",
};

export function normalizeColor(raw?: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (!value) return null;

  if (NAMED_COLORS[value]) return NAMED_COLORS[value];

  if (/^#[0-9a-f]{3}$/.test(value)) {
    const [r, g, b] = value.slice(1).split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^#[0-9a-f]{6}$/.test(value)) return value;

  const rgb = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const channel = (part: string) => {
      const percent = part.endsWith("%");
      const num = parseFloat(part);
      if (!Number.isFinite(num)) return null;
      return percent ? Math.round((num / 100) * 255) : Math.round(num);
    };
    const [r, g, b] = [channel(parts[0]), channel(parts[1]), channel(parts[2])];
    if (r === null || g === null || b === null) return null;
    const clamp = (n: number) => Math.min(255, Math.max(0, n));
    const alphaRaw = parts[3];
    if (alphaRaw !== undefined) {
      const alpha = parseFloat(alphaRaw);
      if (!Number.isFinite(alpha)) return null;
      if (alpha >= 1) return `rgb(${clamp(r)}, ${clamp(g)}, ${clamp(b)})`;
      const rounded = Math.round(alpha * 100) / 100;
      return `rgba(${clamp(r)}, ${clamp(g)}, ${clamp(b)}, ${rounded})`;
    }
    return `rgb(${clamp(r)}, ${clamp(g)}, ${clamp(b)})`;
  }

  return null;
}

export function normalizeLength(raw?: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  if (/^-?\d+(\.\d+)?(px|em|rem|%|vh|vw)$/.test(value)) return value;
  if (/^-?\d+(\.\d+)?$/.test(value)) return `${value}px`;
  const pt = value.match(/^(-?\d+(?:\.\d+)?)pt$/);
  if (pt) return `${(parseFloat(pt[1]) * 1.3333).toFixed(1)}px`;
  return null;
}

export function normalizeLineHeight(raw?: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (value === "normal") return "normal";
  if (/^\d+(\.\d+)?$/.test(value)) return String(Math.min(3, Math.max(1, parseFloat(value))));
  return normalizeLength(value);
}

export function normalizeFontWeight(raw?: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (value === "normal" || value === "bold") return value;
  if (value === "bolder") return "700";
  if (value === "lighter") return "300";
  if (/^[1-9]00$/.test(value)) return value;
  return null;
}

export function normalizeFontFamily(raw?: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const isMono = /mono|consolas|courier|menlo/.test(lower);
  if (isMono) return FONT_STACKS[1];
  const isSerif = /\bserif\b/.test(lower) && !/sans-serif/.test(lower);
  if (isSerif) {
    // 明确指定 Times/宋体一类时保留衬线语义
    return FONT_STACKS[2];
  }
  return FONT_STACKS[0];
}

export function normalizeSpacing(raw?: string | null): string | null {
  if (!raw) return null;
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const parsed = parts.map((part) => {
    if (part === "auto") return "auto";
    return normalizeLength(part);
  });
  if (parsed.some((part) => part === null)) return null;
  return parsed.join(" ");
}

function parseDeclarations(style?: string | null) {
  const map: Record<string, string> = {};
  if (!style) return map;
  for (const chunk of style.split(";")) {
    const index = chunk.indexOf(":");
    if (index === -1) continue;
    const key = chunk.slice(0, index).trim().toLowerCase();
    const value = chunk.slice(index + 1).trim();
    if (key && value && !map[key]) map[key] = value;
  }
  return map;
}

/**
 * 从 HTML 的 <style> 块里收集选择器规则。
 * 微信正文里常见的写法是 `.rich_media_content p { ... }` 这类，正文节点带 class。
 */
function collectCssRules(html: string) {
  const rules: { selector: string; declarations: Record<string, string> }[] = [];
  const styleBlocks = html.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) ?? [];
  for (const block of styleBlocks) {
    const body = block.replace(/^<style[^>]*>/i, "").replace(/<\/style>$/i, "");
    for (const match of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = match[1]
        .split(",")
        .map((selector) => selector.trim())
        .filter(Boolean);
      const declarations = parseDeclarations(match[2]);
      for (const selector of selectors) {
        rules.push({ selector, declarations });
      }
    }
  }
  return rules;
}

function matchesRule(
  selector: string,
  tag: string,
  node: cheerio.Cheerio<AnyNode>,
): boolean {
  const name = tag.toLowerCase();
  const cleaned = selector
    .replace(/\s*>\s*/g, " ")
    .replace(/:[:a-z-]+(\([^)]*\))?/g, "")
    .trim();
  if (!cleaned) return false;
  const lastToken = cleaned.split(/\s+/).pop() ?? "";
  if (/^[a-z][a-z0-9]*$/i.test(lastToken)) {
    return name === lastToken.toLowerCase();
  }
  const classMatch = lastToken.match(/^\.([\w-]+)$/);
  if (classMatch) {
    return node.hasClass(classMatch[1]);
  }
  const attributeMatch = lastToken.match(/^([a-z0-9]+)\.([\w-]+)$/i);
  if (attributeMatch) {
    return (
      name === attributeMatch[1].toLowerCase() &&
      node.hasClass(attributeMatch[2])
    );
  }
  return false;
}

function styleForNode(
  node: cheerio.Cheerio<AnyNode>,
  tag: string,
  rules: { selector: string; declarations: Record<string, string> }[],
) {
  const collected: Record<string, string> = {};
  // 后写的规则优先级更高（简化版层叠）
  for (const rule of rules) {
    if (matchesRule(rule.selector, tag, node)) {
      Object.assign(collected, rule.declarations);
    }
  }
  // 行内样式优先级最高
  Object.assign(collected, parseDeclarations(node.attr("style")));
  return collected;
}

const ELEMENT_TAGS = new Set([
  "p","h1","h2","h3","h4","h5","h6","blockquote","pre","code","a","strong","b","em","i","ul","ol","li","table","th","td","hr","img","div","section","body","span",
]);

function isElementNode(node: AnyNode | undefined): node is Element {
  return node?.type === "tag";
}

function elementTag(node: cheerio.Cheerio<AnyNode>, fallback: string): string {
  const element = node.get(0);
  if (!isElementNode(element)) return fallback;
  const tag = element.name.toLowerCase();
  return ELEMENT_TAGS.has(tag) ? tag : fallback;
}

function firstStyled(
  $: cheerio.CheerioAPI,
  selector: string,
  rules: { selector: string; declarations: Record<string, string> }[],
) {
  const node = $(selector).first();
  if (!node.length) return { node, style: {} as Record<string, string> };
  const tag = elementTag(node, selector);
  return { node, style: styleForNode(node, tag, rules) };
}

const DEFAULT_FOREGROUND = "#333333";
const DEFAULTS: ThemeTokens = {
  page: {
    background: "#ffffff",
    color: DEFAULT_FOREGROUND,
    fontFamily: FONT_STACKS[0],
    fontSize: "16px",
    lineHeight: "1.75",
    padding: "24px 16px",
  },
  headings: {
    h1: { fontSize: "28px", fontWeight: "700", color: "#1a1a1a", lineHeight: "1.4", margin: "0 0 24px" },
    h2: { fontSize: "22px", fontWeight: "700", color: "#1a1a1a", lineHeight: "1.5", margin: "32px 0 16px" },
    h3: { fontSize: "18px", fontWeight: "700", color: "#1a1a1a", lineHeight: "1.6", margin: "24px 0 12px" },
    h4: { fontSize: "16px", fontWeight: "700", color: "#1a1a1a", lineHeight: "1.6", margin: "20px 0 10px" },
    h5: { fontSize: "15px", fontWeight: "700", color: "#1a1a1a", lineHeight: "1.6", margin: "18px 0 8px" },
    h6: { fontSize: "14px", fontWeight: "700", color: "#666666", lineHeight: "1.6", margin: "16px 0 8px" },
  },
  paragraph: { margin: "0 0 16px", fontSize: "16px", lineHeight: "1.75", color: DEFAULT_FOREGROUND },
  link: { color: "#576b95", textDecoration: "none", borderBottom: "none" },
  linkUrl: { fontSize: "12px", color: "#999999", wordBreak: "break-all" },
  strong: { fontWeight: "700", color: "#1a1a1a" },
  em: { fontStyle: "italic" },
  del: { color: "#999999" },
  inlineCode: {
    background: "#f2f0ec",
    color: "#b4552d",
    fontSize: "14px",
    padding: "2px 6px",
    borderRadius: "3px",
    fontFamily: FONT_STACKS[1],
  },
  codeBlock: {
    background: "#f2f0ec",
    color: "#333333",
    fontSize: "13px",
    lineHeight: "1.7",
    padding: "14px 16px",
    borderRadius: "6px",
    fontFamily: FONT_STACKS[1],
  },
  codeLang: { fontSize: "11px", color: "#8a8378", marginBottom: "6px", letterSpacing: "0.5px" },
  blockquote: {
    background: "#f5f2ed",
    color: "#6b645c",
    borderLeft: "3px solid #d8d2c8",
    padding: "12px 16px",
    margin: "20px 0",
    borderRadius: "0 4px 4px 0",
  },
  list: { paddingLeft: "24px", margin: "0 0 18px" },
  listItem: { margin: "8px 0", lineHeight: "1.8" },
  table: { borderColor: "#e5e0d8", headerBackground: "#f2f0ec", cellPadding: "8px 10px", fontSize: "14px", color: DEFAULT_FOREGROUND },
  hr: { borderTop: "1px solid #e5e0d8", margin: "28px 0" },
  image: { maxWidth: "100%", borderRadius: "4px", display: "block", margin: "16px auto" },
  checkbox: { color: "#2f6f68", fontWeight: "700" },
};

function pick<T extends Record<string, unknown>>(
  output: T,
  key: keyof T,
  value: unknown,
) {
  if (value === null || value === undefined || value === "") return;
  (output as Record<string, unknown>)[key as string] = value;
}

function borderFromStyle(style: Record<string, string>, side: "left" | "bottom" | "top") {
  const shorthand = style[`border-${side}`] ?? style["border"];
  if (!shorthand) return null;
  const value = shorthand.trim().toLowerCase();
  if (value === "none" || value === "0") return "none";
  const match = value.match(
    /^(\d+(?:\.\d+)?(?:px|em|rem))\s+(solid|dashed|dotted)\s+(.+)$/,
  );
  if (!match) return null;
  const color = normalizeColor(match[3]);
  if (!color) return null;
  return `${match[1]} ${match[2]} ${color}`;
}

/**
 * 从公众号文章 HTML 抽取排版 tokens。
 *
 * 优先级：节点行内样式 > <style> 规则 > 同类元素多数票 > 默认值。
 * 输出未经 schema 校验，调用方需再走一次 themeInputSchema。
 */
export function extractThemeTokens(html: string): ThemeTokens {
  const $ = cheerio.load(html);
  const rules = collectCssRules(html);

  const tokens = JSON.parse(JSON.stringify(DEFAULTS)) as ThemeTokens;

  // —— 页面层：取正文容器 ——
  const rootSelector = "#js_content, .rich_media_content";
  const root = $(rootSelector).first();
  const rootStyle = root.length ? styleForNode(root, elementTag(root, "div"), rules) : {};
  // 页面背景常写在 body / 最外层
  const bodyStyle = { ...styleForNode($("body"), "body", rules) };
  const pageBackground =
    normalizeColor(rootStyle.background ?? rootStyle["background-color"]) ??
    normalizeColor(bodyStyle.background ?? bodyStyle["background-color"]);
  const pageColor = normalizeColor(rootStyle.color ?? bodyStyle.color);
  const pageFont = normalizeFontFamily(rootStyle["font-family"] ?? bodyStyle["font-family"]);
  const pageSize = normalizeLength(rootStyle["font-size"] ?? bodyStyle["font-size"]);
  const pageLine = normalizeLineHeight(rootStyle["line-height"] ?? bodyStyle["line-height"]);

  pick(tokens.page, "background", pageBackground);
  pick(tokens.page, "color", pageColor);
  pick(tokens.page, "fontFamily", pageFont);
  pick(tokens.page, "fontSize", pageSize);
  pick(tokens.page, "lineHeight", pageLine);

  // —— 段落 ——
  // 公众号文章常见两种形态：真正的 <p>，以及「每个文字块一个 <section>」。
  // 优先用 <p>；不足 3 个时才把带文本的 section 当作段落候选。
  const textBlocks = (selector: string, tag: string) =>
    $(selector)
      .toArray()
      .map((el) => styleForNode($(el), tag, rules))
      .filter((style) => Boolean(style["font-size"] || style.color || style["line-height"]));

  // 注意：rootSelector 本身带逗号，不能直接拼接，否则 `#js_content` 会单独成一个选择器
  let blockStyles = textBlocks("#js_content p, .rich_media_content p", "p");
  if (blockStyles.length < 3) {
    const sectionStyles = textBlocks("#js_content section, .rich_media_content section", "section");
    if (sectionStyles.length > blockStyles.length) {
      blockStyles = sectionStyles;
    }
  }

  if (blockStyles.length) {
    const tally = (key: string) => {
      const counts = new Map<string, number>();
      for (const style of blockStyles) {
        const raw = style[key];
        if (!raw) continue;
        const normalized =
          key === "color"
            ? normalizeColor(raw)
            : key === "font-size"
              ? normalizeLength(raw)
              : key === "line-height"
                ? normalizeLineHeight(raw)
                : key === "margin"
                  ? normalizeSpacing(raw)
                  : key === "font-family"
                    ? raw
                    : null;
        if (!normalized) continue;
        counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
      }
      let best: string | null = null;
      let bestCount = 0;
      for (const [value, count] of counts) {
        if (count > bestCount) {
          best = value;
          bestCount = count;
        }
      }
      return best;
    };
    const blockColor = tally("color");
    const blockSize = tally("font-size");
    const blockLine = tally("line-height");
    const blockMargin = tally("margin");
    const blockFont = tally("font-family");

    pick(tokens.paragraph, "color", blockColor);
    pick(tokens.paragraph, "fontSize", blockSize);
    pick(tokens.paragraph, "lineHeight", blockLine);
    pick(tokens.paragraph, "margin", blockMargin);

    // section 排版把字号写在块上，页面层没显式值时跟随
    if (blockStyles.length >= 3) {
      if (!pageSize) pick(tokens.page, "fontSize", blockSize);
      if (!pageLine) pick(tokens.page, "lineHeight", blockLine);
      if (!pageColor) pick(tokens.page, "color", blockColor);
      if (!pageFont && blockFont) {
        pick(tokens.page, "fontFamily", normalizeFontFamily(blockFont));
      }
    }
  }

  // —— 标题 ——
  for (const level of ["h1", "h2", "h3", "h4", "h5", "h6"] as const) {
    const { style } = firstStyled($, `#js_content ${level}, .rich_media_content ${level}, ${level}`, rules);
    if (!Object.keys(style).length) continue;
    const target = tokens.headings[level];
    pick(target, "fontSize", normalizeLength(style["font-size"]));
    pick(target, "fontWeight", normalizeFontWeight(style["font-weight"]));
    pick(target, "color", normalizeColor(style.color));
    pick(target, "lineHeight", normalizeLineHeight(style["line-height"]));
    pick(target, "margin", normalizeSpacing(style.margin));
    pick(target, "paddingLeft", normalizeLength(style["padding-left"]));
    pick(target, "paddingBottom", normalizeLength(style["padding-bottom"]));
    pick(target, "letterSpacing", normalizeLength(style["letter-spacing"]));
    const leftBorder = borderFromStyle(style, "left");
    if (leftBorder) target.borderLeft = leftBorder;
    const bottomBorder = borderFromStyle(style, "bottom");
    if (bottomBorder) target.borderBottom = bottomBorder;
  }

  // —— 引用 ——
  const quote = firstStyled($, "#js_content blockquote, .rich_media_content blockquote, blockquote", rules);
  if (Object.keys(quote.style).length) {
    const style = quote.style;
    pick(tokens.blockquote, "background", normalizeColor(style.background ?? style["background-color"]));
    pick(tokens.blockquote, "color", normalizeColor(style.color));
    pick(tokens.blockquote, "padding", normalizeSpacing(style.padding));
    pick(tokens.blockquote, "margin", normalizeSpacing(style.margin));
    pick(tokens.blockquote, "borderRadius", normalizeSpacing(style["border-radius"]));
    const left = borderFromStyle(style, "left");
    if (left) tokens.blockquote.borderLeft = left;
  }

  // —— 代码 ——
  const pre = firstStyled($, "#js_content pre, .rich_media_content pre, pre", rules);
  if (Object.keys(pre.style).length) {
    const style = pre.style;
    pick(tokens.codeBlock, "background", normalizeColor(style.background ?? style["background-color"]));
    pick(tokens.codeBlock, "color", normalizeColor(style.color));
    pick(tokens.codeBlock, "fontSize", normalizeLength(style["font-size"]));
    pick(tokens.codeBlock, "lineHeight", normalizeLineHeight(style["line-height"]));
    pick(tokens.codeBlock, "padding", normalizeSpacing(style.padding));
    pick(tokens.codeBlock, "borderRadius", normalizeSpacing(style["border-radius"]));
    pick(tokens.codeBlock, "fontFamily", normalizeFontFamily(style["font-family"]));
  }

  const inlineCode = firstStyled($, "#js_content code, .rich_media_content code, code", rules);
  if (Object.keys(inlineCode.style).length) {
    const style = inlineCode.style;
    pick(tokens.inlineCode, "background", normalizeColor(style.background ?? style["background-color"]));
    pick(tokens.inlineCode, "color", normalizeColor(style.color));
    pick(tokens.inlineCode, "fontSize", normalizeLength(style["font-size"]));
    pick(tokens.inlineCode, "padding", normalizeSpacing(style.padding));
    pick(tokens.inlineCode, "borderRadius", normalizeSpacing(style["border-radius"]));
  }

  // —— 链接 / 强调 / 删除线 ——
  const link = firstStyled($, "#js_content a, .rich_media_content a, a", rules);
  if (Object.keys(link.style).length) {
    pick(tokens.link, "color", normalizeColor(link.style.color));
    const decoration = link.style["text-decoration"] ?? link.style["text-decoration-line"];
    if (decoration) {
      if (decoration.includes("underline")) tokens.link.textDecoration = "underline";
      else if (decoration.includes("line-through")) tokens.link.textDecoration = "line-through";
      else if (decoration.includes("none")) tokens.link.textDecoration = "none";
    }
    const bottom = borderFromStyle(link.style, "bottom");
    if (bottom) tokens.link.borderBottom = bottom;
  }

  const strong = firstStyled($, "#js_content strong, .rich_media_content strong, strong, #js_content b, b", rules);
  if (Object.keys(strong.style).length) {
    pick(tokens.strong, "fontWeight", normalizeFontWeight(strong.style["font-weight"]));
    pick(tokens.strong, "color", normalizeColor(strong.style.color));
  }

  // —— 列表 ——
  const list = firstStyled($, "#js_content ul, .rich_media_content ul, ul, ol", rules);
  if (Object.keys(list.style).length) {
    pick(tokens.list, "paddingLeft", normalizeLength(list.style["padding-left"]));
    pick(tokens.list, "margin", normalizeSpacing(list.style.margin));
  }
  const listItem = firstStyled($, "#js_content li, .rich_media_content li, li", rules);
  if (Object.keys(listItem.style).length) {
    pick(tokens.listItem, "lineHeight", normalizeLineHeight(listItem.style["line-height"]));
    pick(tokens.listItem, "margin", normalizeSpacing(listItem.style.margin));
  }

  // —— 表格 ——
  const table = firstStyled($, "#js_content table, .rich_media_content table, table", rules);
  if (Object.keys(table.style).length) {
    pick(tokens.table, "borderColor", normalizeColor(table.style["border-color"]));
    pick(tokens.table, "fontSize", normalizeLength(table.style["font-size"]));
    pick(tokens.table, "color", normalizeColor(table.style.color));
    pick(tokens.table, "cellPadding", normalizeSpacing(table.style.padding));
  }
  const th = firstStyled($, "#js_content th, .rich_media_content th, th", rules);
  if (Object.keys(th.style).length) {
    pick(tokens.table, "headerBackground", normalizeColor(th.style.background ?? th.style["background-color"]));
  }

  // —— 分隔线 ——
  const hr = firstStyled($, "hr", rules);
  if (Object.keys(hr.style).length) {
    const top = borderFromStyle(hr.style, "top");
    if (top) tokens.hr.borderTop = top;
    pick(tokens.hr, "margin", normalizeSpacing(hr.style.margin));
  }

  // —— 图片 ——
  const image = firstStyled($, "#js_content img, .rich_media_content img, img", rules);
  if (Object.keys(image.style).length) {
    pick(tokens.image, "maxWidth", normalizeLength(image.style["max-width"]));
    pick(tokens.image, "borderRadius", normalizeSpacing(image.style["border-radius"]));
    pick(tokens.image, "margin", normalizeSpacing(image.style.margin));
  }

  // 页面层缺失时才从段落回落；注意判断的是各自的值，不是字体家族
  if (!pageColor && tokens.paragraph.color) {
    tokens.page.color = tokens.paragraph.color;
  }
  if (!pageSize && tokens.paragraph.fontSize) {
    tokens.page.fontSize = tokens.paragraph.fontSize;
  }
  if (!pageLine && tokens.paragraph.lineHeight) {
    tokens.page.lineHeight = tokens.paragraph.lineHeight;
  }
  if (!pageFont && tokens.paragraph.color) {
    tokens.page.fontFamily = FONT_STACKS[0];
  }

  return tokens;
}

/** 从文章里抽标题、摘要和标签，方便导入后直接当主题元数据。 */
export function extractArticleMeta(html: string) {
  const $ = cheerio.load(html);
  const title =
    $("#activity-name").text().trim() ||
    $("meta[property='og:title']").attr("content")?.trim() ||
    $("title").text().trim() ||
    "";
  const author =
    $("#js_name").text().trim() ||
    $("meta[name='author']").attr("content")?.trim() ||
    "";
  const description =
    $("meta[name='description']").attr("content")?.trim() ||
    $("meta[property='og:description']").attr("content")?.trim() ||
    "";
  return { title, author, description };
}
