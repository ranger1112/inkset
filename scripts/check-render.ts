import { css, isSafeUrl, renderMarkdown } from "../src/lib/render";
import { SAMPLE_MARKDOWN } from "../src/lib/sample";
import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";
import { accentOf, borderColorOf, parseTokensSafe } from "../src/lib/theme-presentation";
import { SAMPLE_TOKENS } from "../src/lib/theme-defaults";

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

const html = renderMarkdown(SAMPLE_MARKDOWN, seedThemes[0].tokens, {
  mode: "wechat",
  breaks: true,
});

console.log("html length:", html.length);
check("页面 section", html.startsWith("<section"));
check("代码块", html.includes("<pre"));
check("表格", html.includes("<table"));
check(
  "原始 HTML 被转义",
  renderMarkdown("<script>alert(1)</script>", seedThemes[0].tokens).includes(
    "&lt;script&gt;",
  ),
);

// 属性逃逸：颜色 / 边框值里的引号、分号、反斜杠必须被 schema 拒绝
const evilValues: [field: "color" | "border", value: string][] = [
  ["color", 'rgb(1" onmouseover="alert(1)'],
  ["color", 'rgb(0,0,0)" onmouseover="alert(1)'],
  ["color", "red;position:fixed"],
  ["color", "rgb(0,0,0);background:url(javascript:alert(1))"],
  ["color", "rgba(0,0,0,0)\\75 rl(javascript:alert(1))"],
  ["border", '1px solid rgba(0,"); position:fixed'],
];

evilValues.forEach(([field, value], index) => {
  const evil = JSON.parse(JSON.stringify(seedThemes[0]));
  if (field === "color") evil.tokens.page.background = value;
  else evil.tokens.blockquote.borderLeft = value;
  check(
    `危险值 #${index + 1} 被拒绝: ${value}`,
    !themeInputSchema.safeParse(evil).success,
  );
});

const unknown = JSON.parse(JSON.stringify(seedThemes[0]));
unknown.tokens.page.evil = "#fff";
check("未知 key 被拒绝", !themeInputSchema.safeParse(unknown).success);

const outOfRangeAlpha = JSON.parse(JSON.stringify(seedThemes[0]));
outOfRangeAlpha.tokens.page.background = "rgba(0,0,0,2)";
check(
  "越界 alpha 被拒绝: rgba(0,0,0,2)",
  !themeInputSchema.safeParse(outOfRangeAlpha).success,
);

for (const value of ["rgba(0,0,0,0.5)", "rgba(0,0,0,50%)", "rgb(10, 20, 30)"]) {
  const legal = JSON.parse(JSON.stringify(seedThemes[0]));
  legal.tokens.page.background = value;
  check(`合法颜色通过: ${value}`, themeInputSchema.safeParse(legal).success);
}

// 防御纵深：即使值绕过 schema，css() 也不能输出可逃逸的 style
check(
  "css() 不给引号留活口",
  !css({ background: 'rgb(1" onmouseover="alert(1)' }).includes('"'),
);
check("css() 丢弃分号值", css({ background: "red;position:fixed" }) === "");
check("css() 丢弃反斜杠值", css({ background: "\\75 rl(red)" }) === "");

// 端到端：坏 token 直接喂给 renderer，输出里不能出现可执行的属性
const badTokens = JSON.parse(JSON.stringify(seedThemes[0].tokens));
badTokens.page.background = 'rgb(1" onmouseover="alert(1)';
const badHtml = renderMarkdown("x", badTokens);
check("renderer 输出无 onmouseover 属性", !badHtml.includes('onmouseover="'));

// 合法字体栈含单引号，必须继续渲染
check(
  "合法字体栈保留",
  css({ fontFamily: seedThemes[0].tokens.page.fontFamily }).includes(
    seedThemes[0].tokens.page.fontFamily ?? "",
  ),
);

// —— 表格字号同样必须经过 css() 转义 ——
const evilTable = JSON.parse(JSON.stringify(seedThemes[0].tokens));
evilTable.table.fontSize = '16px" onmouseover="alert(1)';
const evilTableHtml = renderMarkdown("| a |\n|---|\n| b |", evilTable);
check(
  "表格字号不能逃逸属性",
  !evilTableHtml.includes('onmouseover="'),
);

// —— 边框颜色提取 ——
check(
  "边框色：rgb 带空格不被截断",
  borderColorOf("1px solid rgb(1, 2, 3)") === "rgb(1, 2, 3)",
);
check("边框色：none 返回 null", borderColorOf("none") === null);
check("边框色：0 返回 null", borderColorOf("0") === null);
check("边框色：空值返回 null", borderColorOf(undefined) === null);
check(
  "边框色：默认色不被当成边框色",
  accentOf({
    ...seedThemes[0].tokens,
    headings: {
      ...seedThemes[0].tokens.headings,
      h2: { ...seedThemes[0].tokens.headings.h2, borderLeft: "none" },
    },
  }) === seedThemes[0].tokens.link.color,
);

// —— tokens 安全解析 ——
check(
  "不合法 tokens 回落到默认值",
  parseTokensSafe({ page: {} }).page.background === SAMPLE_TOKENS.page.background,
);
check(
  "合法 tokens 原样解析",
  parseTokensSafe(seedThemes[0].tokens).page.background ===
    seedThemes[0].tokens.page.background,
);

// —— URL 协议白名单 ——
check("安全：https 放行", isSafeUrl("https://example.com"));
check("安全：http 放行", isSafeUrl("http://example.com"));
check("安全：相对路径放行", isSafeUrl("/posts/1"));
check("安全：锚点放行", isSafeUrl("#section"));
check("安全：空值拒绝", !isSafeUrl(""));
check("安全：javascript: 拒绝", !isSafeUrl("javascript:alert(1)"));
check("安全：大小写绕过拒绝", !isSafeUrl("JavaScript:alert(1)"));
check("安全：data: 拒绝", !isSafeUrl("data:text/html,<script>alert(1)</script>"));
check("安全：vbscript: 拒绝", !isSafeUrl("vbscript:msgbox(1)"));
check("安全：制表符绕过拒绝", !isSafeUrl("java\tscript:alert(1)"));
check("安全：换行绕过拒绝", !isSafeUrl("java\nscript:alert(1)"));
check("安全：mailto 默认拒绝", !isSafeUrl("mailto:a@b.co"));
check("安全：链接允许 mailto", isSafeUrl("mailto:a@b.co", { allowMailto: true }));
check("安全：图片不允许 mailto", !isSafeUrl("mailto:a@b.co"));

// blog 模式：不安全链接降级为 span，不出现 href
const blogEvil = renderMarkdown("[点我](javascript:alert(1))", seedThemes[0].tokens, {
  mode: "blog",
});
check("blog 模式：javascript 链接无 href", !blogEvil.includes("href="));
check("blog 模式：仍保留可见文字", blogEvil.includes("点我"));

const blogSafe = renderMarkdown("[官网](https://example.com)", seedThemes[0].tokens, {
  mode: "blog",
});
check("blog 模式：安全链接保留 href", blogSafe.includes('href="https://example.com"'));

// 图片：不安全 src 只留 alt 文本，不生成 <img>
const evilImage = renderMarkdown(
  "![截图](javascript:alert(1))",
  seedThemes[0].tokens,
  { mode: "blog" },
);
check("图片：javascript src 不生成 img", !evilImage.includes("<img"));
check("图片：仍保留 alt 文本", evilImage.includes("截图"));

// —— 段落间距转 padding（不受 margin 折叠影响）——
function paragraphStyleOf(html: string): string {
  return html.match(/<p style="([^"]*)"/)?.[1] ?? "";
}

const spacingTokens = JSON.parse(JSON.stringify(seedThemes[0].tokens));
spacingTokens.paragraph.margin = "24px 0px";

const spacingHtml = renderMarkdown("正文段落。", spacingTokens, { mode: "wechat" });
const spacingStyle = paragraphStyleOf(spacingHtml);
check("段落 margin 被清零", spacingStyle.includes("margin:0"));
check("段落间距写进 padding-bottom", spacingStyle.includes("padding-bottom:12px"));
check("段落间距写进 padding-top", spacingStyle.includes("padding-top:12px"));
check("不再残留 margin-bottom", !spacingStyle.includes("margin-bottom"));

// 三值简写：上 / 左右 / 下
const threeValue = JSON.parse(JSON.stringify(seedThemes[0].tokens));
threeValue.paragraph.margin = "8px 0px 24px";
const threeStyle = paragraphStyleOf(
  renderMarkdown("正文。", threeValue, { mode: "wechat" }),
);
check(
  "三值简写的下边距取第三项",
  threeStyle.includes("padding-top:4px") && threeStyle.includes("padding-bottom:12px"),
);

// 0 间距不应产生 padding
const zeroSpacing = JSON.parse(JSON.stringify(seedThemes[0].tokens));
zeroSpacing.paragraph.margin = "0";
const zeroStyle = paragraphStyleOf(
  renderMarkdown("正文。", zeroSpacing, { mode: "wechat" }),
);
check(
  "0 间距产出 0 padding",
  zeroStyle.includes("padding-top:0") && zeroStyle.includes("padding-bottom:0"),
);

// 引用内部的段落要收紧，不能带上段落间距
const quoteHtml = renderMarkdown("> 引用文字", spacingTokens, { mode: "wechat" });
const quoteInner = quoteHtml.match(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/)?.[1] ?? "";
const quotePStyle = quoteInner.match(/<p style="([^"]*)"/)?.[1] ?? "";
check(
  "引用内段落不撑开间距",
  quotePStyle.includes("padding-bottom:0") && quotePStyle.includes("padding-top:0"),
);

// —— 代码块外框：plain / mac ——
const CODE_MD = "```js\nconst x = 1;\n```";

// 默认（没有 frame 字段）保持原样：语言名单独一行，没有圆点
const plainHtml = renderMarkdown(CODE_MD, seedThemes[0].tokens, { mode: "wechat" });
check("默认外框不渲染交通灯", !plainHtml.includes("#ff5f57"));
check("默认外框保留语言标签", plainHtml.includes(">js<"));

// frame: "mac" → 三个圆点 + 语言名收进标题栏
const macTokens = JSON.parse(JSON.stringify(seedThemes[0].tokens));
macTokens.codeBlock.frame = "mac";
const macHtml = renderMarkdown(CODE_MD, macTokens, { mode: "wechat" });
check("mac 外框有红色圆点", macHtml.includes("background:#ff5f57"));
check("mac 外框有黄色圆点", macHtml.includes("background:#febc2e"));
check("mac 外框有绿色圆点", macHtml.includes("background:#28c840"));
check("mac 外框圆点是圆形的", macHtml.includes("border-radius:50%"));
check("mac 外框语言名仍在", macHtml.includes(">js<"));
check("mac 外框标题栏包住浮动元素", macHtml.includes("overflow:hidden"));
// 语言名进入标题栏：带 float:right，而不是原来单独占一行的标签
const macLangStyle = macHtml.match(/<section style="([^"]*)">js<\/section>/)?.[1] ?? "";
check("mac 外框语言名右浮在标题栏", macLangStyle.includes("float:right"));
const plainLangStyle = plainHtml.match(/<section style="([^"]*)">js<\/section>/)?.[1] ?? "";
check("普通外框语言名不浮动", !plainLangStyle.includes("float:"));

// 无语言时只渲染圆点
const macNoLang = renderMarkdown("```\nplain text\n```", macTokens, { mode: "wechat" });
check("mac 外框无语言时仍渲染圆点", macNoLang.includes("#ff5f57"));
check("mac 外框无语言时没有空标签", !macNoLang.includes(">undefined<"));

// 代码正文不受影响（高亮会把 token 拆进 span，按片段断言）
check("mac 外框代码正文正常", macHtml.includes("<code") && macHtml.includes("const"));

// 协议校验：合法值通过，非法值拒绝
const schemaOk = JSON.parse(JSON.stringify(seedThemes[0]));
schemaOk.tokens.codeBlock.frame = "mac";
check("协议接受 frame=mac", themeInputSchema.safeParse(schemaOk).success);

const schemaBad = JSON.parse(JSON.stringify(seedThemes[0]));
schemaBad.tokens.codeBlock.frame = "<script>";
check("协议拒绝非法 frame", !themeInputSchema.safeParse(schemaBad).success);

const schemaAbsent = JSON.parse(JSON.stringify(seedThemes[0]));
delete schemaAbsent.tokens.codeBlock.frame;
check("协议接受缺省 frame", themeInputSchema.safeParse(schemaAbsent).success);

// —— 语法高亮：内联着色 ——
const JS_MD = "```js\n// 注释\nconst n = 42;\nfunction hi() { return 1; }\n```";

const hlHtml = renderMarkdown(JS_MD, seedThemes[0].tokens, { mode: "wechat" });
const hlCode = hlHtml.match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1] ?? "";

check("高亮：有关键字颜色", hlCode.includes('color:#a626a4'));
check("高亮：有数字颜色", hlCode.includes('color:#986801'));
check("高亮：注释带斜体", hlCode.includes("font-style:italic"));
check("高亮：不残留 class 属性", !/class="/.test(hlCode));
check("高亮：没有空 span", !/<span\s*>/.test(hlCode));
check("高亮：代码内容完整", hlCode.includes("const"));

// 深色代码底要换成亮色配色
const darkTheme = seedThemes.find((theme) => theme.category === "dark");
check("存在深色种子主题", Boolean(darkTheme));
if (darkTheme) {
  const darkHtml = renderMarkdown(JS_MD, darkTheme.tokens, { mode: "wechat" });
  const darkCode = darkHtml.match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1] ?? "";
  check("深色主题用亮色关键字", darkCode.includes("color:#c678dd"));
  check("深色主题不用浅色关键字", !darkCode.includes("color:#a626a4"));
}

// 显式关闭
const offTokens = JSON.parse(JSON.stringify(seedThemes[0].tokens));
offTokens.codeBlock.highlight = "off";
const offHtml = renderMarkdown(JS_MD, offTokens, { mode: "wechat" });
const offCode = offHtml.match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1] ?? "";
check("关闭高亮后没有颜色", !offCode.includes("color:#a626a4"));
check("关闭高亮后代码仍在", offCode.includes("const"));

// 不支持的语言退回纯文本，不能把代码吞掉
const unknownHtml = renderMarkdown("```rust\nfn main() {}\n```", seedThemes[0].tokens, {
  mode: "wechat",
});
check("未知语言仍渲染代码", unknownHtml.includes("fn main()"));
check("未知语言不着色", !unknownHtml.includes("color:#a626a4"));

// 安全：代码里的 HTML 必须保持转义，不能因为高亮被放出来
const evilCode = renderMarkdown(
  "```html\n<script>alert(1)</script>\n```",
  seedThemes[0].tokens,
  { mode: "wechat" },
);
check("高亮后 <script> 仍被转义", !evilCode.includes("<script>"));
// 尖括号被 hljs 转义成实体（可能夹在 span 之间，按 `&lt;` 断言）
check("高亮后尖括号仍是实体", evilCode.includes("&lt;") && !evilCode.includes("<script"));

// 协议校验
const onSchema = JSON.parse(JSON.stringify(seedThemes[0]));
onSchema.tokens.codeBlock.highlight = "on";
check("协议接受 highlight=on", themeInputSchema.safeParse(onSchema).success);

const offSchema = JSON.parse(JSON.stringify(seedThemes[0]));
offSchema.tokens.codeBlock.highlight = "off";
check("协议接受 highlight=off", themeInputSchema.safeParse(offSchema).success);

const badSchema = JSON.parse(JSON.stringify(seedThemes[0]));
badSchema.tokens.codeBlock.highlight = "maybe";
check("协议拒绝非法 highlight", !themeInputSchema.safeParse(badSchema).success);

const absentSchema = JSON.parse(JSON.stringify(seedThemes[0]));
delete absentSchema.tokens.codeBlock.highlight;
check("协议接受缺省 highlight", themeInputSchema.safeParse(absentSchema).success);

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
