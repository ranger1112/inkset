/* eslint-disable @typescript-eslint/no-explicit-any */
import { marked, type Token } from "marked";
import { highlightToInlineHtml, pickPalette } from "./syntax";
import { scaleSpacingLength } from "./box-spacing";
import type { ThemeTokens } from "./theme-schema";

export type RenderMode = "wechat" | "blog";

const escapeHtml = (value: unknown = "") =>
  String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch] as string));

const kebab = (key: string) => key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/**
 * 链接与图片的 URL 白名单。
 *
 * Markdown 里的 href 是外部数据，`javascript:` / `data:` / `vbscript:`
 * 在 `mode: "blog"` 的 `<a>` 与所有 `<img src>` 上都会成为 XSS 面。
 * 只放行 http(s)、mailto（仅链接）与相对路径。
 */
const SAFE_PROTOCOLS = new Set(["http:", "https:"]);

export function isSafeUrl(raw: string, options: { allowMailto?: boolean } = {}): boolean {
  const value = String(raw ?? "").trim();
  if (!value) return false;
  // 控制字符可以拆开 `java\tscript:` 绕过协议检测，一律拒绝
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;

  // 相对路径：/foo、./foo、../foo、#anchor、?query
  if (/^(?:\/|\.\/|\.\.\/|#|\?)/.test(value)) return true;
  // 没有协议头也没有斜杠的，交给浏览器当相对路径处理
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return true;

  try {
    const protocol = new URL(value, "https://placeholder.invalid").protocol;
    if (SAFE_PROTOCOLS.has(protocol)) return true;
    if (options.allowMailto && protocol === "mailto:") return true;
    return false;
  } catch {
    return false;
  }
}

// 属性值里出现引号会从 style="..." 逃逸，转义成实体；分号和反斜杠会破坏声明结构，直接丢弃
const escapeStyleValue = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function css(obj: Record<string, unknown> = {}) {
  return Object.entries(obj)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .filter(([, value]) => !/[;\\]/.test(String(value)))
    .map(([key, value]) => `${kebab(key)}:${escapeStyleValue(String(value))}`)
    .join(";");
}

// 对齐取值来自 marked 的 token（left/center/right），仍是外部数据，做一次白名单
/**
 * 把段落 `margin` 简写转换成 `padding` 声明。
 *
 * - 上下边距折半后写进 padding-top / padding-bottom（不折叠，可叠加）
 * - 左右边距**不再使用**：公众号正文的左右留白由 page.padding 负责，
 *   段落自己再加一层会让行宽变窄。这里显式置 0，避免残留 margin 左右值
 *   在嵌套场景（引用、列表）里重复叠加。
 * - 同时把 margin 清零，确保浏览器不再拿它参与折叠
 */
function paragraphSpacingAsPadding(margin: string | undefined): Record<string, string> {
  const parts = (margin ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { margin: "0", paddingTop: "0", paddingBottom: "0" };
  }

  const pickTop = parts[0];
  const pickBottom =
    parts.length === 1 ? parts[0] : parts.length >= 3 ? parts[2] : parts[0];

  return {
    margin: "0",
    paddingTop: scaleSpacingLength(pickTop, 0.5),
    paddingBottom: scaleSpacingLength(pickBottom, 0.5),
  };
}

const ALIGNMENT = new Set(["left", "center", "right"]);
const alignStyle = (align?: string) =>
  align && ALIGNMENT.has(align) ? `text-align:${align};` : "";

// 软换行两侧已有空白、中日韩文字或全角标点时直接相连。
const NO_JOIN_SPACE = /[\s\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;

// 原始 HTML 会被转义，这个内部标记只来自列表正文中的 Markdown 软换行。
const LIST_SOFT_BREAK = "<wbr>";

function joinListSoftBreaks(html: string): string {
  if (!html.includes(LIST_SOFT_BREAK)) return html;

  // 每个片段只看首尾的可见文字，跨越 strong、链接等行内样式判断中西文间距。
  const parts = html.split(LIST_SOFT_BREAK);
  const joined: string[] = [];
  let previous = "";
  for (const part of parts) {
    // 图片在行内占一个位置。用对象替代字符参与间距判断，保留英文两侧的空格。
    const text = part.replace(/<[^>]+>/g, (tag) => (tag.startsWith("<img ") ? "\uFFFC" : ""));
    if (previous && text && !NO_JOIN_SPACE.test(previous + text[0])) {
      joined.push(" ");
    }
    joined.push(part);
    previous = text.slice(-1);
  }
  return joined.join("");
}

export function renderMarkdown(
  markdown: string,
  tokens: ThemeTokens,
  options: {
    mode?: RenderMode;
    breaks?: boolean;
    localImages?: boolean;
    /** 导出给公众号时去掉页面顶部留白，避免首段前出现无法删除的空白。 */
    stripTopPadding?: boolean;
  } = {},
) {
  const mode = options.mode ?? "wechat";
  const renderer = new marked.Renderer();
  const page = tokens.page;
  const headings = tokens.headings;
  const paragraph = tokens.paragraph;
  const link = tokens.link;
  const linkUrl = tokens.linkUrl;
  const strong = tokens.strong;
  const em = tokens.em;
  const del = tokens.del;
  const inlineCode = tokens.inlineCode;
  const codeBlock = tokens.codeBlock;
  const codeLang = tokens.codeLang;
  const blockquote = tokens.blockquote;
  const list = tokens.list;
  const listItem = tokens.listItem;
  const table = tokens.table;
  const hr = tokens.hr;
  const image = tokens.image;
  const checkbox = tokens.checkbox;

  renderer.space = () => "";

  renderer.heading = function ({ tokens: inline, depth }: any) {
    const tag = `h${depth}` as keyof typeof headings;
    const style = css(headings[tag] ?? headings.h3);
    return `<${tag} style="${style}">${this.parser.parseInline(inline)}</${tag}>\n`;
  };

  // 段落间距用 padding 承载，不用 margin。
  //
  // 相邻块元素的上下 margin 会折叠成较大值：段间距设 4px，遇到
  // 标题的 40px 上边距就被完全吃掉，用户看到「改了没反应」。
  // padding 不参与折叠，与相邻元素的 margin 相加，所见即所得。
  //
  // 上下各取一半，让段前段后都被撑开；水平方向沿用 margin 的左右值。
  const paragraphStyle = css({ ...paragraph, ...paragraphSpacingAsPadding(paragraph.margin) });
  renderer.paragraph = function ({ tokens: inline }) {
    return `<p style="${paragraphStyle}">${this.parser.parseInline(inline)}</p>\n`;
  };

  // macOS 窗口的三个交通灯圆点。颜色固定——这个 frame 的语义就是
  // 「看起来像 Mac 窗口」，换成可配置的颜色反而破坏它。
  const MAC_DOTS = ["#ff5f57", "#febc2e", "#28c840"];

  /**
   * Mac 窗口风格标题栏：左侧三个圆点，右侧语言名。
   *
   * 公众号粘贴会丢弃没有文字的空 span，所以圆点用带颜色的 ● 字符承载，
   * 不依赖背景色和圆角；语言名用 float:right 贴到同一条线上，外层
   * overflow:hidden 用来包住浮动子元素，否则标题栏会塌陷成 0 高。
   */
  function macTitleBar(lang: string): string {
    const dots = MAC_DOTS.map(
      (color) =>
        `<span style="color:${color};font-size:12px;line-height:14px;margin-right:4px;vertical-align:middle;">●</span>`,
    ).join("");
    const langLabel = lang
      ? `<section style="${css({
          float: "right",
          fontSize: "11px",
          lineHeight: "14px",
          letterSpacing: "0.08em",
          opacity: "0.55",
          color: codeBlock.color,
          fontFamily: codeBlock.fontFamily,
        })}">${lang}</section>`
      : "";
    return `<section style="margin:0 0 12px;padding:0 0 10px;border-bottom:1px solid rgba(127,127,127,0.28);line-height:14px;overflow:hidden;">${dots}${langLabel}</section>`;
  }

  renderer.code = function ({ text, lang, escaped }: any) {
    const raw = String(text ?? "");
    // 高亮默认开：语言不认识或显式关闭时退回纯文本，绝不让代码消失
    const highlighted =
      codeBlock.highlight === "off" || !lang
        ? null
        : highlightToInlineHtml(
            raw,
            lang,
            // 代码块背景透明时，真正露出来的是页面背景
            pickPalette(codeBlock.background, page.background),
          );
    const body = highlighted ?? (escaped ? raw : escapeHtml(raw));
    const langText = lang ? escapeHtml(lang) : "";
    const isMac = codeBlock.frame === "mac";
    // Mac 风格把语言名收进标题栏，不再单独占一行；
    // 普通风格保持原来的行为
    const label = isMac
      ? macTitleBar(langText)
      : langText
        ? `<section style="${css(codeLang)}">${langText}</section>`
        : "";
    const wrap = css({
      background: codeBlock.background,
      borderRadius: codeBlock.borderRadius,
      padding: codeBlock.padding,
      margin: codeBlock.margin ?? "20px 0",
    });
    const pre = css({
      margin: "0",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
      overflowWrap: "anywhere",
      fontFamily: codeBlock.fontFamily,
      fontSize: codeBlock.fontSize,
      lineHeight: codeBlock.lineHeight,
      color: codeBlock.color,
      background: "transparent",
    });
    return `<section style="${wrap}">${label}<pre style="${pre}"><code style="font-family:inherit;background:transparent;color:inherit;font-size:inherit;padding:0;border-radius:0;">${body}</code></pre></section>\n`;
  };

  renderer.blockquote = function ({ tokens: inner }: any) {
    // 引用内部的段落要收紧：外面已经有引用自己的 padding，
    // 段落再撑上下留白会让引用块虚胖。这里直接替换成紧凑版。
    const pStyleCompact = css({
      ...paragraph,
      margin: "0",
      paddingTop: "0",
      paddingBottom: "0",
    });
    let body = this.parser.parse(inner);
    body = body.split(`style="${paragraphStyle}"`).join(`style="${pStyleCompact}"`);
    return `<blockquote style="${css(blockquote)}">${body}</blockquote>\n`;
  };

  renderer.list = function ({ ordered, start, items }) {
    const tag = ordered ? "ol" : "ul";
    const startAttr = ordered && start !== 1 ? ` start="${start}"` : "";
    // Tailwind 的 preflight 会把 ol/ul 的 list-style 清成 none，预览里编号和
    // 圆点就没了；公众号编辑器也会重置。显式写死最稳。
    const style = css({
      ...list,
      listStyleType: ordered ? "decimal" : "disc",
      listStylePosition: "outside",
    });
    // 项目之间不留换行：复制到公众号时，松散标记偶尔会被当成空行
    return `<${tag}${startAttr} style="${style}">${items
      .map((item) => this.listitem(item))
      .join("")}</${tag}>\n`;
  };

  // 行内 token 的递归渲染共享这个标志；嵌套列表和代码块由块级解析器单独处理。
  let inWechatListText = false;
  function listText(inline: Token[]): string {
    if (mode === "blog") return renderer.parser.parseInline(inline);
    inWechatListText = true;
    try {
      const body = joinListSoftBreaks(renderer.parser.parseInline(inline));
      // 预览保留原生列表；「复制到公众号」会把每项的行内正文导出为带标记的段落。
      return body.includes("<") ? `<span style="display:inline">${body}</span>` : body;
    } finally {
      inWechatListText = false;
    }
  }

  renderer.listitem = function ({ tokens }) {
    const multipleParagraphs = tokens.filter((token) => token.type === "paragraph").length > 1;
    let body = "";
    const inline: Token[] = [];
    const flushInline = () => {
      if (inline.length) body += listText(inline.splice(0));
    };
    for (const token of tokens) {
      if (token.type === "checkbox" || token.type === "text") {
        // 紧凑任务项的 checkbox 和 text 都是 li 的直接子 token。
        inline.push(token);
      } else if (token.type === "paragraph") {
        flushInline();
        const content = listText(token.tokens ?? []);
        body += multipleParagraphs ? `<p style="${paragraphStyle}">${content}</p>` : content;
      } else {
        flushInline();
        body += this.parser.parse([token]).trimEnd();
      }
    }
    flushInline();
    return `<li style="${css(listItem)}">${body}</li>`;
  };

  renderer.checkbox = function ({ checked }) {
    return `<span style="${css(checkbox)}">${checked ? "☑" : "☐"}</span> `;
  };

  renderer.table = function ({ header, rows }: any) {
    const border = `1px solid ${table.borderColor}`;
    const cell = css({
      border,
      padding: table.cellPadding,
      fontSize: table.fontSize,
      color: table.color,
      verticalAlign: "top",
      wordBreak: "break-word",
    });
    const head = css({
      border,
      padding: table.cellPadding,
      fontSize: table.fontSize,
      color: table.color,
      background: table.headerBackground,
      fontWeight: "700",
      verticalAlign: "top",
      wordBreak: "break-word",
    });
    const thead = `<thead><tr>${header
      .map(
        (cellToken: any) =>
          `<th style="${head};${alignStyle(cellToken.align)}">${this.parser.parseInline(cellToken.tokens)}</th>`,
      )
      .join("")}</tr></thead>`;
    const tbody = rows.length
      ? `<tbody>${rows
          .map(
            (row: any[]) =>
              `<tr>${row
                .map(
                  (cellToken: any) =>
                    `<td style="${cell};${alignStyle(cellToken.align)}">${this.parser.parseInline(cellToken.tokens)}</td>`,
                )
                .join("")}</tr>`,
          )
          .join("")}</tbody>`
      : "";
    // 表格容器同样走 css()，避免 token 值绕过属性转义
    const tableStyle = css({
      borderCollapse: "collapse",
      width: "100%",
      fontSize: table.fontSize,
    });
    return `<section style="${css({ margin: table.margin ?? "20px 0", overflowX: "auto" })}"><table style="${tableStyle}">${thead}${tbody}</table></section>\n`;
  };

  renderer.hr = () => `<hr style="${css(hr)}">\n`;

  renderer.strong = function ({ tokens: inner }: any) {
    return `<strong style="${css(strong)}">${this.parser.parseInline(inner)}</strong>`;
  };

  renderer.em = function ({ tokens: inner }: any) {
    return `<em style="${css(em)}">${this.parser.parseInline(inner)}</em>`;
  };

  renderer.del = function ({ tokens: inner }: any) {
    return `<del style="${css(del)}">${this.parser.parseInline(inner)}</del>`;
  };

  renderer.codespan = function ({ text }) {
    // 微信列表里的行内代码用同款样式的 span，允许编辑器按行内内容粘贴。
    if (inWechatListText) {
      return `<span style="${css({ fontFamily: "monospace", ...inlineCode })}">${escapeHtml(text)}</span>`;
    }
    return `<code style="${css(inlineCode)}">${escapeHtml(text)}</code>`;
  };

  renderer.br = ({ raw }) => {
    if (!/^ ?\n/.test(raw)) return "<br>"; // 两个空格或反斜杠开头是显式换行
    if (inWechatListText) return LIST_SOFT_BREAK;
    return options.breaks === false ? raw : "<br>";
  };

  renderer.link = function ({ href, title, text, tokens: inner, autolink }: any) {
    const content = autolink ? escapeHtml(text) : this.parser.parseInline(inner);
    const hrefText = escapeHtml(href);

    if (mode === "wechat") {
      if (!href || href.startsWith("#")) return `<span style="${css(link)}">${content}</span>`;
      if (autolink || text === href) return `<span style="${css(link)}">${hrefText}</span>`;
      return `<span style="${css(link)}">${content}</span><span style="${css(linkUrl)}"> (${hrefText})</span>`;
    }

    // 不安全协议降级成纯文本：保留可见内容与样式，不生成可点击的 <a>
    if (!isSafeUrl(href, { allowMailto: true })) {
      return `<span style="${css(link)}">${content}</span>`;
    }

    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<a href="${hrefText}"${titleAttr} style="${css(link)}">${content}</a>`;
  };

  renderer.image = function ({ href, title, text }: any) {
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    // 只有工作台可以解析本机图片。预览和复制各自填入实际来源。
    const local = options.localImages && /^inkset-image:([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(href);
    if (local) {
      return `<img data-inkset-image="${local[1]}" alt="${escapeHtml(text || "图片")}"${titleAttr} style="${css(image)}">`;
    }
    const src = isSafeUrl(href) ? href : "";
    if (!src) {
      // 不安全或空 src：只留 alt 文本，避免浏览器去请求怪协议
      return `<span style="${css(image)}">${escapeHtml(text || "")}</span>`;
    }
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(text || "")}"${titleAttr} style="${css(image)}">`;
  };

  // 平台不允许 Markdown 里的原始 HTML 执行，直接转义成文本
  renderer.html = function ({ text }: any) {
    return escapeHtml(text);
  };

  const body = marked.parse(String(markdown || ""), {
    gfm: true,
    // 微信模式需要给列表解析出软换行 token，列表外的显示选项由 renderer.br 处理。
    breaks: mode === "wechat" || options.breaks !== false,
    renderer,
  });

  const pageStyle = css({
    ...page,
    ...(options.stripTopPadding ? { paddingTop: "0" } : {}),
    boxSizing: "border-box",
    wordBreak: "break-word",
    overflowWrap: "anywhere",
  });

  return `<section style="${pageStyle}">${body}</section>`;
}
