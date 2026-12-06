import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";

/**
 * 代码高亮 → 内联样式。
 *
 * 公众号编辑器会剥掉 `<style>` 和 `class`，所以 highlight.js 输出的
 * `<span class="hljs-keyword">` 必须当场翻译成 `style="color:#..."`。
 * 类名映射不到的颜色直接丢掉 class（留一个无样式 span，视觉上是正文色）。
 *
 * 只注册常用语言：全量语言包会让客户端 bundle 膨胀好几倍。
 */
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("bash", bash);
hljs.registerLanguage("python", python);
hljs.registerLanguage("css", css);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("go", go);
hljs.registerLanguage("java", java);
hljs.registerLanguage("sql", sql);

// Markdown 里常见的写法与 hljs 的语言名不一致，这里做一层别名
const ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  py: "python",
  htm: "xml",
  html: "xml",
  svg: "xml",
  vue: "xml",
  yml: "bash", // 没有 yaml 语言包，退化成纯文本更安全
  yaml: "bash",
  golang: "go",
  postgres: "sql",
  postgresql: "sql",
  mysql: "sql",
};

export type SyntaxPalette = {
  keyword: string;
  string: string;
  number: string;
  comment: string;
  function: string;
  title: string;
  literal: string;
  builtin: string;
  attr: string;
  variable: string;
  operator: string;
};

/** 浅色代码底：One Light 系，对比度全部 ≥ 4.5:1 */
const LIGHT: SyntaxPalette = {
  keyword: "#a626a4",
  string: "#50a14f",
  number: "#986801",
  comment: "#8c8f96",
  function: "#4078f2",
  title: "#c18401",
  literal: "#0184bc",
  builtin: "#0184bc",
  attr: "#e45649",
  variable: "#383a42",
  operator: "#383a42",
};

/** 深色代码底：One Dark 系 */
const DARK: SyntaxPalette = {
  keyword: "#c678dd",
  string: "#98c379",
  number: "#d19a66",
  comment: "#7f848e",
  function: "#61afef",
  title: "#e5c07b",
  literal: "#56b6c2",
  builtin: "#56b6c2",
  attr: "#e06c75",
  variable: "#abb2bf",
  operator: "#abb2bf",
};

type TokenKey = keyof SyntaxPalette;

/** hljs 的 token 类名 → 调色板里的槽位 */
const TOKEN_MAP: Record<string, TokenKey> = {
  "hljs-keyword": "keyword",
  "hljs-selector-tag": "keyword",
  "hljs-name": "keyword",
  "hljs-literal": "literal",
  "hljs-built_in": "builtin",
  "hljs-type": "builtin",
  "hljs-string": "string",
  "hljs-regexp": "string",
  "hljs-symbol": "string",
  "hljs-addition": "string",
  "hljs-number": "number",
  "hljs-comment": "comment",
  "hljs-quote": "comment",
  "hljs-meta": "comment",
  "hljs-deletion": "comment",
  "hljs-function": "function",
  "hljs-title": "title",
  "hljs-section": "title",
  "hljs-class": "title",
  "hljs-attr": "attr",
  "hljs-attribute": "attr",
  "hljs-property": "attr",
  "hljs-selector-class": "attr",
  "hljs-selector-id": "attr",
  "hljs-variable": "variable",
  "hljs-params": "variable",
  "hljs-template-variable": "variable",
  "hljs-operator": "operator",
  "hljs-punctuation": "operator",
  "hljs-tag": "operator",
};

/** ITU-R BT.601 亮度，足够区分深浅 */
function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isDarkBackground(background: string | undefined): boolean {
  const rgb = parseColor(background);
  return rgb ? luminance(rgb) < 0.5 : false;
}

function parseColor(value: string | undefined): [number, number, number] | null {
  const raw = (value ?? "").trim().toLowerCase();
  if (!raw || raw === "transparent" || raw === "currentcolor") return null;

  const hex = raw.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    const digits = hex[1];
    if (digits.length === 3 || digits.length === 4) {
      const [r, g, b] = digits.split("").map((d) => parseInt(d + d, 16));
      return [r, g, b];
    }
    if (digits.length === 6 || digits.length === 8) {
      return [
        parseInt(digits.slice(0, 2), 16),
        parseInt(digits.slice(2, 4), 16),
        parseInt(digits.slice(4, 6), 16),
      ];
    }
    return null;
  }

  const rgbMatch = raw.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/,
  );
  if (rgbMatch) {
    return [
      Number(rgbMatch[1]),
      Number(rgbMatch[2]),
      Number(rgbMatch[3]),
    ];
  }

  return null;
}

/**
 * 按背景明暗选配色。
 *
 * 依次尝试传入的背景：代码块背景是 `transparent` 时，真正露出来的是
 * 页面背景，所以要传进来做兜底。全都解析不出来就按浅色处理——
 * 公众号的默认底色绝大多数是白的。
 */
export function pickPalette(
  ...backgrounds: (string | undefined)[]
): SyntaxPalette {
  for (const background of backgrounds) {
    const rgb = parseColor(background);
    if (rgb) return luminance(rgb) < 0.5 ? DARK : LIGHT;
  }
  return LIGHT;
}

/** 语言名归一：未注册的语言返回 null，交给调用方退回纯文本 */
export function resolveLanguage(lang: string): string | null {
  const name = lang.trim().toLowerCase();
  if (!name) return null;
  const resolved = ALIASES[name] ?? name;
  return hljs.getLanguage(resolved) ? resolved : null;
}

/**
 * 把一段代码高亮成内联样式 HTML。
 *
 * 语言不认识时返回 null——调用方应退回转义后的纯文本，
 * 不要因为高亮失败把整段代码吞掉。
 */
export function highlightToInlineHtml(
  code: string,
  lang: string,
  palette: SyntaxPalette,
): string | null {
  const language = resolveLanguage(lang);
  if (!language) return null;

  try {
    const { value } = hljs.highlight(code, {
      language,
      ignoreIllegals: true,
    });
    return inlineTokenColors(value, palette);
  } catch {
    return null;
  }
}

/**
 * hljs 的 `<span class="hljs-keyword">` → `<span style="color:#...">`。
 *
 * 注释额外加斜体，这是代码排版里通行的可读性约定。
 * 映射不到颜色的类名直接去掉，保留无样式 span（无害）。
 */
export function inlineTokenColors(html: string, palette: SyntaxPalette): string {
  return html.replace(/class="([^"]+)"/g, (_match, classes: string) => {
    const key = classes
      .split(/\s+/)
      .map((name) => TOKEN_MAP[name])
      .find(Boolean);

    // 映射不到时显式继承代码块文字色：直接删掉 class 会留下
    // 空的 `<span >`，既难看又可能被公众号编辑器改写
    if (!key) return 'style="color:inherit"';
    const color = palette[key];
    const italic = key === "comment" ? "font-style:italic;" : "";
    return `style="color:${color};${italic}"`;
  });
}
