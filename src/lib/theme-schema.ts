import { z } from "zod";

// 引号、分号、反斜杠都能从 style="..." 或 CSS 声明里逃逸，和 url()/expression() 一起拒绝
const FORBIDDEN =
  /(url\s*\(|expression\s*\(|javascript\s*:|@import|<|>|position\s*:|behavior\s*:|-moz-binding|["'\\;])/i;

// 颜色只接受结构化的十六进制 / 数字 rgb()，不再允许括号内任意字符
const HEX_COLOR = "#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})";
// alpha 只接受 0-1 的无单位数值或百分比，裸数字 2 这种越界值直接拒绝
const RGB_COLOR =
  "rgba?\\(\\s*(?:\\d{1,3}(?:\\.\\d+)?%?\\s*,\\s*){2}\\d{1,3}(?:\\.\\d+)?%?(?:\\s*,\\s*(?:0|1|0?\\.\\d+|1\\.0+|\\d{1,3}(?:\\.\\d+)?%))?\\s*\\)";
const COLOR_VALUE = `(?:${HEX_COLOR}|${RGB_COLOR}|transparent|currentColor)`;
const COLOR = new RegExp(`^${COLOR_VALUE}$`, "i");

/** 编辑器的颜色草稿校验：只放行协议允许的颜色写法。 */
export function isThemeColor(value: string): boolean {
  return COLOR.test(value.trim());
}

const LENGTH_ONE = /^-?\d+(\.\d+)?(px|em|rem|%|vh|vw)?$/;
const LENGTH_LIST =
  /^(-?\d+(\.\d+)?(px|em|rem|%|vh|vw)?|auto)(\s+(-?\d+(\.\d+)?(px|em|rem|%|vh|vw)?|auto)){0,3}$/;
const BORDER = new RegExp(
  `^(?:0|none|\\d+(?:\\.\\d+)?(?:px|em|rem)\\s+(?:solid|dashed|dotted)\\s+${COLOR_VALUE})$`,
  "i",
);
const LINE_HEIGHT = /^(\d+(\.\d+)?|\d+(\.\d+)?(px|em|rem)|normal)$/;
const LETTER_SPACING = /^(\d+(\.\d+)?(px|em|rem)|normal)$/;

export const FONT_STACKS = [
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
  "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
  "Georgia, 'Times New Roman', serif",
  "system-ui, -apple-system, sans-serif",
] as const;

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CATEGORIES = ["minimal", "tech", "magazine", "warm", "dark", "other"] as const;
export const LICENSES = ["MIT", "CC-BY-4.0", "CC0-1.0", "All Rights Reserved"] as const;

const base = z.string().max(200).refine((value) => !FORBIDDEN.test(value), "样式值包含被禁止的 CSS 片段");
const color = base.regex(COLOR, "颜色格式不合法");
const length = base.regex(LENGTH_ONE, "长度格式不合法");
const lengthList = base.regex(LENGTH_LIST, "长度列表格式不合法");
const border = base.regex(BORDER, "边框格式不合法");
const lineHeight = base.regex(LINE_HEIGHT, "行高格式不合法");
const letterSpacing = base.regex(LETTER_SPACING, "字距格式不合法");
const fontWeight = z.enum(["normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"]);
const fontFamily = z.enum(FONT_STACKS);

type Kind =
  | "color"
  | "length"
  | "lengthList"
  | "border"
  | "lineHeight"
  | "letterSpacing"
  | "fontWeight"
  | "fontFamily"
  | "enum";

function valueSchema(kind: Kind, values?: readonly string[]) {
  switch (kind) {
    case "color":
      return color;
    case "length":
      return length;
    case "lengthList":
      return lengthList;
    case "border":
      return border;
    case "lineHeight":
      return lineHeight;
    case "letterSpacing":
      return letterSpacing;
    case "fontWeight":
      return fontWeight;
    case "fontFamily":
      return fontFamily;
    case "enum":
      if (!values?.length) throw new Error("enum values required");
      return z.enum(values as [string, ...string[]]);
  }
}

type Field = Kind | readonly string[];

type StyleObject = z.ZodObject<Record<string, z.ZodType<string | undefined>>>;

function group(fields: Record<string, Field>): StyleObject {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const [key, field] of Object.entries(fields)) {
    const schema = Array.isArray(field)
      ? valueSchema("enum", field as readonly string[])
      : valueSchema(field as Kind);
    shape[key] = schema.optional();
  }
  return z.strictObject(shape) as unknown as StyleObject;
}

const page = group({
  background: "color",
  color: "color",
  fontFamily: "fontFamily",
  fontSize: "length",
  lineHeight: "lineHeight",
  padding: "lengthList",
});

const heading = group({
  fontSize: "length",
  fontWeight: "fontWeight",
  color: "color",
  lineHeight: "lineHeight",
  margin: "lengthList",
  paddingLeft: "length",
  paddingBottom: "length",
  borderLeft: "border",
  borderBottom: "border",
  letterSpacing: "letterSpacing",
});

const headings = z.strictObject({
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading,
});

const paragraph = group({
  margin: "lengthList",
  fontSize: "length",
  lineHeight: "lineHeight",
  color: "color",
});

const link = group({
  color: "color",
  textDecoration: ["none", "underline", "line-through"],
  borderBottom: "border",
});

const linkUrl = group({
  fontSize: "length",
  color: "color",
  wordBreak: ["normal", "break-word", "break-all", "keep-all"],
});

const strong = group({
  fontWeight: "fontWeight",
  color: "color",
});

const em = group({
  fontStyle: ["normal", "italic"],
});

const del = group({
  color: "color",
});

const inlineCode = group({
  background: "color",
  color: "color",
  fontSize: "length",
  padding: "lengthList",
  borderRadius: "lengthList",
  fontFamily: "fontFamily",
});

const codeBlock = group({
  background: "color",
  color: "color",
  fontSize: "length",
  lineHeight: "lineHeight",
  margin: "lengthList",
  padding: "lengthList",
  borderRadius: "lengthList",
  fontFamily: "fontFamily",
  // 代码块外框：plain = 现在这样；mac = 顶部加一条带三个圆点的标题栏。
  // 可选，旧主题没有这个字段时按 plain 渲染。
  frame: ["plain", "mac"],
  // 语法高亮：默认开启，配色按代码块背景明暗自动选。
  // 显式写 off 才关闭。
  highlight: ["on", "off"],
});

const codeLang = group({
  fontSize: "length",
  color: "color",
  marginBottom: "length",
  letterSpacing: "letterSpacing",
});

const blockquote = group({
  background: "color",
  color: "color",
  borderLeft: "border",
  padding: "lengthList",
  margin: "lengthList",
  borderRadius: "lengthList",
});

const list = group({
  paddingLeft: "length",
  margin: "lengthList",
});

const listItem = group({
  margin: "lengthList",
  lineHeight: "lineHeight",
});

const table = group({
  margin: "lengthList",
  borderColor: "color",
  headerBackground: "color",
  cellPadding: "lengthList",
  fontSize: "length",
  color: "color",
});

const hr = group({
  borderTop: "border",
  margin: "lengthList",
});

const image = group({
  maxWidth: "length",
  borderRadius: "lengthList",
  display: ["block", "inline", "inline-block", "none"],
  margin: "lengthList",
});

const checkbox = group({
  color: "color",
  fontWeight: "fontWeight",
});

export const tokensSchema = z.strictObject({
  page,
  headings,
  paragraph,
  link,
  linkUrl,
  strong,
  em,
  del,
  inlineCode,
  codeBlock,
  codeLang,
  blockquote,
  list,
  listItem,
  table,
  hr,
  image,
  checkbox,
});

export type ThemeTokens = z.infer<typeof tokensSchema>;

export const themeInputSchema = z.strictObject({
  schemaVersion: z.literal(1).default(1),
  slug: z.string().regex(SLUG_REGEX, "slug 只能包含小写字母、数字和连字符").min(2).max(60),
  name: z.string().trim().min(1, "名称不能为空").max(40),
  description: z.string().trim().min(1, "描述不能为空").max(200),
  platform: z.literal("wechat").default("wechat"),
  category: z.enum(CATEGORIES).optional(),
  tags: z
    .array(z.string().trim().min(1).max(12))
    .min(1, "至少一个标签")
    .max(5, "最多 5 个标签")
    .refine(
      (tags) => new Set(tags).size === tags.length,
      "标签不能重复",
    ),
  license: z.enum(LICENSES),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "版本号必须是 SemVer，例如 1.0.0"),
  price: z.number().int().min(0).default(0),
  currency: z.enum(["CNY", "USD"]).default("CNY"),
  tokens: tokensSchema,
});

export type ThemeInput = z.infer<typeof themeInputSchema>;

export function formatZodError(error: z.ZodError) {
  return z.flattenError(error);
}
