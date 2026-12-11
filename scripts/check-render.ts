import { load } from "cheerio";
import { css, isSafeUrl, renderMarkdown } from "../src/lib/render";
import { SAMPLE_MARKDOWN } from "../src/lib/sample";
import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";
import { accentOf, borderColorOf, parseTokensSafe } from "../src/lib/theme-presentation";
import { SAMPLE_TOKENS } from "../src/lib/theme-defaults";
import { getRegionSpacing, updateRegionSpacing } from "../src/lib/region-spacing";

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

// 旧值折半只支持 px/em/rem/%；其它合法格式保持原样，不能偷偷换解释。
for (const [margin, expectedTop, expectedBottom] of [
  ["2.5em auto 3.25rem 4px", "1.25em", "1.63rem"],
  ["-1.25px 0 3.33%", "-0.62px", "1.67%"],
  ["3vh 0 2vw", "3vh", "2vw"],
  ["auto 0 12", "auto", "12"],
] as const) {
  const tokens = { ...seedThemes[0].tokens, paragraph: { margin } };
  const style = paragraphStyleOf(renderMarkdown("正文。", tokens));
  const spacing = getRegionSpacing(tokens, "paragraph");
  check(
    `段落历史格式保持原渲染：${margin}`,
    style.includes(`padding-top:${expectedTop}`) && style.includes(`padding-bottom:${expectedBottom}`),
  );
  check(
    `段落编辑器读值与渲染一致：${margin}`,
    spacing.top === expectedTop && spacing.bottom === expectedBottom,
  );
}
const missingParagraphMargin = { ...seedThemes[0].tokens, paragraph: {} };
check(
  "缺省段落间距仍渲染为 0，不注入默认留白",
  paragraphStyleOf(renderMarkdown("正文。", missingParagraphMargin)) ===
    "margin:0;padding-top:0;padding-bottom:0",
);
const editedParagraph = updateRegionSpacing(spacingTokens, "paragraph", "top", "2.5rem");
check(
  "段落单边编辑只改变该边实际 padding",
  paragraphStyleOf(renderMarkdown("正文。", editedParagraph)).includes("padding-top:2.5rem;padding-bottom:12px"),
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
const TABLE_MD = "| a |\n|---|\n| b |";
for (const mode of ["wechat", "blog"] as const) {
  for (const frame of ["plain", "mac"] as const) {
    for (const margin of [undefined, "3px auto 7px 2em", "0"]) {
      const tokens = structuredClone(seedThemes[0].tokens);
      tokens.codeBlock.frame = frame;
      tokens.codeBlock.margin = margin;
      const $ = load(renderMarkdown(CODE_MD, tokens, { mode }));
      const wrapper = $("pre").parent();
      check(
        `${mode} ${frame} 代码块外边距：${margin ?? "缺省"}`,
        wrapper.attr("style")?.includes(`margin:${margin ?? "20px 0"}`) === true,
      );
      check(
        `${mode} ${frame} 外边距不改变代码框 padding`,
        wrapper.css("padding") === tokens.codeBlock.padding && $("pre").css("margin") === "0",
      );
      if (frame === "mac") {
        check(
          `${mode} mac 外边距不改变标题栏内部 margin`,
          wrapper.children("section").first().css("margin") === "0 0 12px",
        );
      }
    }
  }
  for (const margin of [undefined, "3px auto 7px 2em", "0"]) {
    const tokens = structuredClone(seedThemes[0].tokens);
    tokens.table.margin = margin;
    const $ = load(renderMarkdown(TABLE_MD, tokens, { mode }));
    const wrapper = $("table").parent();
    check(
      `${mode} 表格外边距：${margin ?? "缺省"}`,
      wrapper.attr("style") === `margin:${margin ?? "20px 0"};overflow-x:auto`,
    );
    check(
      `${mode} 外边距不改变单元格 padding`,
      $("th").first().css("padding") === tokens.table.cellPadding &&
        $("td").first().css("padding") === tokens.table.cellPadding,
    );
  }
}

for (const region of ["codeBlock", "table"] as const) {
  const markdown = region === "codeBlock" ? CODE_MD : TABLE_MD;
  const legacy = structuredClone(seedThemes[0].tokens);
  delete legacy[region].margin;
  const explicitDefault = structuredClone(legacy);
  explicitDefault[region].margin = "20px 0";
  check(
    `${region} 缺省 margin 保持旧 HTML 字节一致`,
    renderMarkdown(markdown, legacy) === renderMarkdown(markdown, explicitDefault),
  );
}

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

// 公众号把加粗标题和后面的说明拆行的五个原例。
function listDocument(markdown: string, mode: "wechat" | "blog" = "wechat", breaks = true) {
  return load(renderMarkdown(markdown, seedThemes[0].tokens, { mode, breaks }));
}

const rules = [
  ["额度用尽且厂商给了重置时间", "暂停到重置为止。"],
  ["限流且带 `Retry-After`", "暂停到该时间。"],
  ["余额不足", "先停 30 分钟，再次出现依次 2 小时、8 小时、1 天、3 天、1 周。"],
  ["ChatGPT 账号额度用尽", "优先用厂商重置时间；没有就用窗口刷新；都没有则停 5 小时。"],
  ["其他失败", "先停 1 分钟，重复出现翻倍，最多 10 分钟（限流最多 30 分钟）。"],
];
const inlineRow = 'span[style="display:inline"]';
for (const ordered of [false, true]) {
  const tag = ordered ? "ol" : "ul";
  const md = rules.map(([title, detail], i) => {
    const prefix = ordered ? `${i + 3}.` : "-";
    return `${prefix} **${title}**：${detail}`;
  });
  const $ = listDocument(md.join("\n"));
  const list = $(tag);
  const items = list.children("li");
  check(
    `${tag}：每个要点只有一个标记，项目之间没有空白节点`,
    items.length === rules.length &&
      list.contents().length === rules.length &&
      list.css("list-style-type") === (ordered ? "decimal" : "disc") &&
      list.css("list-style-position") === "outside" &&
      (!ordered || list.attr("start") === "3"),
  );
  rules.forEach(([title, detail], i) => {
    const item = items.eq(i);
    const row = item.children(inlineRow);
    const label = title.replaceAll("`", "");
    check(
      `${tag}：${label}和说明在同一个行内容器`,
      item.contents().length === 1 && row.length === 1 &&
        row.children("strong").text() === label && row.text() === `${label}：${detail}` &&
        row.find("br, p, section, div").length === 0,
    );
  });
  const code = items.eq(1).find("strong > span");
  check(
    `${tag}：保留 Retry-After 的行内代码样式`,
    code.text() === "Retry-After" && Boolean(code.css("font-family")) && list.find("code").length === 0,
  );
}

const lineBreakCases: [markdown: string, text: string, breaks: number][] = [
  ["**标题**\n  ：说明", "标题：说明", 0],
  ["**Hello**\n  world", "Hello world", 0],
  ["**前\n  后**：说明", "前后：说明", 0],
  ["[Hello\n    world](#part)", "Hello world", 0],
  ["**甲** \n    *乙*", "甲乙", 0],
  ["**标题**  \n  说明", "标题说明", 1],
  ["**标题**\\\n  说明", "标题说明", 1],
  ["**前  \n  后**：说明", "前后：说明", 1],
];
for (const [source, text, breaks] of lineBreakCases) {
  const row = listDocument(`- ${source}`)("li").children(inlineRow);
  check(
    `列表：${JSON.stringify(source)} 保留 ${breaks} 个显式换行`,
    row.length === 1 && row.text() === text && row.find("br").length === breaks,
  );
}

const $noBreaks = listDocument("甲\n乙\n\n- **甲**\n  乙&#10;丙  \n  丁", "wechat", false);
check(
  "关闭自动换行：普通段落保留原换行，列表只合并源码软换行",
  $noBreaks("p").text() === "甲\n乙" && $noBreaks("p br").length === 0 &&
    $noBreaks("li").text() === "甲乙\n丙丁" && $noBreaks("li br").length === 1,
);

const imageCases = [
  ["Before", "After", "Before ", " After"],
  ["左边", "右边", "左边", "右边"],
  ["左边", "After", "左边", " After"],
];
for (const breaks of [true, false]) {
  for (const [left, right, beforeImage, afterImage] of imageCases) {
    const $ = listDocument(`- ${left}\n  ![图](/pic.png)\n  ${right}`, "wechat", breaks);
    const row = $("li").children(inlineRow);
    const nodes = row.contents();
    check(
      `列表：图片单独占一行时 ${left} / ${right} 的间距（breaks=${breaks}）`,
      nodes.length === 3 && nodes.eq(0).text() === beforeImage &&
        nodes.eq(1).is('img[alt="图"][src="/pic.png"]') && nodes.eq(2).text() === afterImage,
    );
  }
}

const $nested = listDocument("- **父项**：说明\n  3. `low`：子项\n  4. 纯文本");
const parent = $nested("ul > li");
const children = parent.children('ol[start="3"]').children("li");
check(
  "嵌套列表：子列表与父项行内文字同级，并保留编号",
  parent.children(inlineRow).text() === "父项：说明" && children.length === 2,
);
check(
  "嵌套列表：行内代码开头的子项和纯文本子项都保留",
  children.eq(0).children(inlineRow).text() === "low：子项" &&
    children.eq(0).find("code").length === 0 && children.eq(1).html() === "纯文本",
);

const $loose = listDocument("- **第一项**：说明\n\n- 第二项");
check(
  "单段松散列表：标题与说明同属一行",
  $loose("li > p").length === 0 && $loose("li").first().children(inlineRow).text() === "第一项：说明",
);
const paragraphs = listDocument("- **第一段**\n  ：说明\n\n  第二段 `code`  \n  继续")("li > p");
check(
  "多段列表：保留两个段落，只保留作者要求的换行",
  paragraphs.length === 2 && paragraphs.eq(0).text() === "第一段：说明" &&
    paragraphs.eq(0).find("br").length === 0 && paragraphs.eq(1).find("br").length === 1 &&
    paragraphs.eq(1).children(inlineRow).children("span[style]").text() === "code",
);

const tasks = listDocument("- [ ] **待办**：说明\n- [x] 完成")("li");
check(
  "任务列表：勾选状态与文字同在一个行内容器",
  tasks.eq(0).children(inlineRow).text() === "☐ 待办：说明" &&
    tasks.eq(1).children(inlineRow).text() === "☑ 完成",
);
const $fencedItem = listDocument("- **示例**：代码\n  ```\n  a  \n  b\n  ```");
check(
  "列表内围栏代码：代码块与说明同级，保留代码空格和换行",
  $fencedItem("li").children(inlineRow).text() === "示例：代码" &&
    $fencedItem("li > section > pre > code").text() === "a  \nb",
);
const $outside = listDocument("正文 `code`\n下一行\n\n```txt\na\nb\n```");
check(
  "列表外：保留行内代码、段落换行与围栏代码",
  $outside("p code").text() === "code" && $outside("p br").length === 1 &&
    $outside("pre code").text().trimEnd() === "a\nb",
);
const $blog = listDocument("- **标题**\n  `low`：说明", "blog");
check(
  "博客列表：保留 Markdown 换行、加粗与行内代码",
  $blog("li > br").length === 1 && $blog("li > strong").text() === "标题" &&
    $blog("li > code").text() === "low" && $blog("li").children(inlineRow).length === 0,
);

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
