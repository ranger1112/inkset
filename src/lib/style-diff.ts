import { applyBodyStyle, resolveBodyStyle } from "@/lib/body-style";
import type { ThemeTokens } from "@/lib/theme-schema";

export type StyleGroup =
  | "body"
  | "headings"
  | "spacing"
  | "link"
  | "blockquote"
  | "inlineCode"
  | "codeBlock";

export const STYLE_GROUP_LABELS: Record<StyleGroup, string> = {
  body: "正文",
  headings: "标题",
  spacing: "区域间距",
  link: "链接",
  blockquote: "引用",
  inlineCode: "行内代码",
  codeBlock: "代码块",
};

export type StyleField = {
  id: string;
  group: StyleGroup;
  label: string;
  read: (tokens: ThemeTokens) => string | undefined;
  /** 把当前值恢复成 base 里的基准值；直接修改传入的 draft。 */
  reset: (draft: ThemeTokens, base: ThemeTokens) => void;
  format?: (value: string) => string;
};

export type StyleDiff = {
  field: StyleField;
  from: string;
  to: string;
};

const FONT_WEIGHT_LABELS: Record<string, string> = {
  normal: "常规",
  bold: "加粗",
  "500": "中等",
  "600": "半粗",
  "700": "粗体",
  "800": "特粗",
  "900": "超粗",
};

function formatFontFamily(value: string): string {
  return value.split(",")[0].replace(/['"]/g, "").trim() || "默认";
}

function formatFontWeight(value: string): string {
  return FONT_WEIGHT_LABELS[value] ?? value;
}

function formatFrame(value: string): string {
  return value === "mac" ? "Mac 窗口" : "普通";
}

function formatHighlight(value: string): string {
  return value === "off" ? "关闭" : "开启";
}

function borderColor(value: string | undefined): string | undefined {
  if (!value) return value;
  const match = value.match(/(#[0-9a-f]{3,8}|rgba?\([^)]*\)|transparent|currentColor)/i);
  return match?.[1] ?? value;
}

function resetBody(
  draft: ThemeTokens,
  patch: Partial<Parameters<typeof applyBodyStyle>[1]>,
) {
  Object.assign(draft, applyBodyStyle(draft, patch));
}

const headingKeys = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

/** 面板里能编辑的全部属性。顺序就是「已修改」列表的展示顺序。 */
export const STYLE_FIELDS: StyleField[] = [
  {
    id: "body.fontFamily",
    group: "body",
    label: "正文字体",
    read: (tokens) => tokens.page.fontFamily,
    reset: (draft, base) => {
      draft.page.fontFamily = base.page.fontFamily;
    },
    format: formatFontFamily,
  },
  {
    id: "body.fontSize",
    group: "body",
    label: "正文字号",
    read: (tokens) => resolveBodyStyle(tokens).fontSize,
    reset: (draft, base) => {
      resetBody(draft, { fontSize: resolveBodyStyle(base).fontSize });
    },
  },
  {
    id: "body.lineHeight",
    group: "body",
    label: "正文行高",
    read: (tokens) => resolveBodyStyle(tokens).lineHeight,
    reset: (draft, base) => {
      resetBody(draft, { lineHeight: resolveBodyStyle(base).lineHeight });
    },
  },
  {
    id: "body.color",
    group: "body",
    label: "正文颜色",
    read: (tokens) => resolveBodyStyle(tokens).color,
    reset: (draft, base) => {
      resetBody(draft, { color: resolveBodyStyle(base).color });
    },
  },
  {
    id: "page.background",
    group: "body",
    label: "页面背景",
    read: (tokens) => tokens.page.background,
    reset: (draft, base) => {
      draft.page.background = base.page.background;
    },
  },
  {
    id: "headings.h1.fontSize",
    group: "headings",
    label: "一级标题字号",
    read: (tokens) => tokens.headings.h1.fontSize,
    reset: (draft, base) => {
      draft.headings.h1.fontSize = base.headings.h1.fontSize;
    },
  },
  {
    id: "headings.h2.fontSize",
    group: "headings",
    label: "二级标题字号",
    read: (tokens) => tokens.headings.h2.fontSize,
    reset: (draft, base) => {
      draft.headings.h2.fontSize = base.headings.h2.fontSize;
    },
  },
  {
    id: "headings.h3.fontSize",
    group: "headings",
    label: "三级标题字号",
    read: (tokens) => tokens.headings.h3.fontSize,
    reset: (draft, base) => {
      draft.headings.h3.fontSize = base.headings.h3.fontSize;
    },
  },
  {
    id: "headings.h2.fontWeight",
    group: "headings",
    label: "二级标题字重",
    read: (tokens) => tokens.headings.h2.fontWeight,
    reset: (draft, base) => {
      draft.headings.h2.fontWeight = base.headings.h2.fontWeight;
    },
    format: formatFontWeight,
  },
  {
    id: "headings.h2.color",
    group: "headings",
    label: "标题颜色",
    read: (tokens) => tokens.headings.h2.color,
    reset: (draft, base) => {
      for (const key of ["h1", "h2", "h3"] as const) {
        draft.headings[key].color = base.headings[key].color;
      }
    },
  },
  {
    id: "headings.h2.lineHeight",
    group: "headings",
    label: "标题行高",
    read: (tokens) => tokens.headings.h2.lineHeight,
    reset: (draft, base) => {
      draft.headings.h2.lineHeight = base.headings.h2.lineHeight;
    },
  },
  {
    id: "spacing.page.padding",
    group: "spacing",
    label: "页面边距",
    read: (tokens) => tokens.page.padding,
    reset: (draft, base) => {
      draft.page.padding = base.page.padding;
    },
  },
  {
    id: "spacing.paragraph.margin",
    group: "spacing",
    label: "段落间距",
    read: (tokens) => tokens.paragraph.margin,
    reset: (draft, base) => {
      draft.paragraph.margin = base.paragraph.margin;
    },
  },
  ...headingKeys.map<StyleField>((key, index) => ({
    id: `spacing.headings.${key}.margin`,
    group: "spacing",
    label: `${["一", "二", "三", "四", "五", "六"][index]}级标题间距`,
    read: (tokens) => tokens.headings[key].margin,
    reset: (draft, base) => {
      draft.headings[key].margin = base.headings[key].margin;
    },
  })),
  {
    id: "spacing.blockquote.margin",
    group: "spacing",
    label: "引用间距",
    read: (tokens) => tokens.blockquote.margin,
    reset: (draft, base) => {
      draft.blockquote.margin = base.blockquote.margin;
    },
  },
  {
    id: "spacing.codeBlock.margin",
    group: "spacing",
    label: "代码块间距",
    read: (tokens) => tokens.codeBlock.margin,
    reset: (draft, base) => {
      draft.codeBlock.margin = base.codeBlock.margin;
    },
  },
  {
    id: "spacing.table.margin",
    group: "spacing",
    label: "表格间距",
    read: (tokens) => tokens.table.margin,
    reset: (draft, base) => {
      draft.table.margin = base.table.margin;
    },
  },
  {
    id: "spacing.hr.margin",
    group: "spacing",
    label: "分隔线间距",
    read: (tokens) => tokens.hr.margin,
    reset: (draft, base) => {
      draft.hr.margin = base.hr.margin;
    },
  },
  {
    id: "spacing.image.margin",
    group: "spacing",
    label: "图片间距",
    read: (tokens) => tokens.image.margin,
    reset: (draft, base) => {
      draft.image.margin = base.image.margin;
    },
  },
  {
    id: "spacing.list.margin",
    group: "spacing",
    label: "列表间距",
    read: (tokens) => tokens.list.margin,
    reset: (draft, base) => {
      draft.list.margin = base.list.margin;
    },
  },
  {
    id: "spacing.listItem.margin",
    group: "spacing",
    label: "列表项间距",
    read: (tokens) => tokens.listItem.margin,
    reset: (draft, base) => {
      draft.listItem.margin = base.listItem.margin;
    },
  },
  {
    id: "link.color",
    group: "link",
    label: "链接颜色",
    read: (tokens) => tokens.link.color,
    reset: (draft, base) => {
      draft.link.color = base.link.color;
    },
  },
  {
    id: "blockquote.color",
    group: "blockquote",
    label: "引用文字颜色",
    read: (tokens) => tokens.blockquote.color,
    reset: (draft, base) => {
      draft.blockquote.color = base.blockquote.color;
    },
  },
  {
    id: "blockquote.background",
    group: "blockquote",
    label: "引用背景",
    read: (tokens) => tokens.blockquote.background,
    reset: (draft, base) => {
      draft.blockquote.background = base.blockquote.background;
    },
  },
  {
    id: "blockquote.borderLeft",
    group: "blockquote",
    label: "引用左边框",
    read: (tokens) => borderColor(tokens.blockquote.borderLeft),
    reset: (draft, base) => {
      draft.blockquote.borderLeft = base.blockquote.borderLeft;
    },
  },
  {
    id: "inlineCode.background",
    group: "inlineCode",
    label: "行内代码背景",
    read: (tokens) => tokens.inlineCode.background,
    reset: (draft, base) => {
      draft.inlineCode.background = base.inlineCode.background;
    },
  },
  {
    id: "inlineCode.color",
    group: "inlineCode",
    label: "行内代码文字颜色",
    read: (tokens) => tokens.inlineCode.color,
    reset: (draft, base) => {
      draft.inlineCode.color = base.inlineCode.color;
    },
  },
  {
    id: "codeBlock.background",
    group: "codeBlock",
    label: "代码块背景",
    read: (tokens) => tokens.codeBlock.background,
    reset: (draft, base) => {
      draft.codeBlock.background = base.codeBlock.background;
    },
  },
  {
    id: "codeBlock.color",
    group: "codeBlock",
    label: "代码块文字颜色",
    read: (tokens) => tokens.codeBlock.color,
    reset: (draft, base) => {
      draft.codeBlock.color = base.codeBlock.color;
    },
  },
  {
    id: "codeBlock.borderRadius",
    group: "codeBlock",
    label: "代码块圆角",
    read: (tokens) => tokens.codeBlock.borderRadius,
    reset: (draft, base) => {
      draft.codeBlock.borderRadius = base.codeBlock.borderRadius;
    },
  },
  {
    id: "codeBlock.frame",
    group: "codeBlock",
    label: "代码块外框",
    read: (tokens) => tokens.codeBlock.frame,
    reset: (draft, base) => {
      draft.codeBlock.frame = base.codeBlock.frame;
    },
    format: formatFrame,
  },
  {
    id: "codeBlock.highlight",
    group: "codeBlock",
    label: "代码块语法高亮",
    read: (tokens) => tokens.codeBlock.highlight,
    reset: (draft, base) => {
      draft.codeBlock.highlight = base.codeBlock.highlight;
    },
    format: formatHighlight,
  },
];

const FIELDS_BY_ID = new Map(STYLE_FIELDS.map((field) => [field.id, field]));

function display(field: StyleField, value: string | undefined): string {
  if (value === undefined || value === "") return "默认";
  return field.format ? field.format(value) : value;
}

/** 按实际有差异的属性生成列表；改回原值后自然消失。 */
export function diffStyleFields(tokens: ThemeTokens, base: ThemeTokens): StyleDiff[] {
  const diffs: StyleDiff[] = [];
  for (const field of STYLE_FIELDS) {
    const current = field.read(tokens);
    const original = field.read(base);
    if (current === original) continue;
    diffs.push({
      field,
      from: display(field, original),
      to: display(field, current),
    });
  }
  return diffs;
}

/** 单项恢复到基准值，返回新的 tokens；字段 id 不存在时原样返回。 */
export function resetStyleField(
  tokens: ThemeTokens,
  base: ThemeTokens,
  id: string,
): ThemeTokens {
  const field = FIELDS_BY_ID.get(id);
  if (!field) return tokens;
  const next = JSON.parse(JSON.stringify(tokens)) as ThemeTokens;
  field.reset(next, base);
  return next;
}
