import {
  extractArticleMeta,
  extractThemeTokens,
  normalizeColor,
  normalizeFontFamily,
  normalizeLength,
  normalizeLineHeight,
  normalizeSpacing,
} from "../src/lib/theme-extract";
import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";
import { compareSemver, stableStringify } from "../src/lib/theme-versioning";

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

// —— 归一化 ——
check("颜色：命名色转 hex", normalizeColor("white") === "#ffffff");
check("颜色：三位 hex 展开", normalizeColor("#f0a") === "#ff00aa");
check("颜色：大写 hex 归一", normalizeColor("#AABBCC") === "#aabbcc");
check("颜色：rgb 转规范写法", normalizeColor("rgb(1,2,3)") === "rgb(1, 2, 3)");
check("颜色：rgba 保留 alpha", normalizeColor("rgba(0,0,0,0.5)") === "rgba(0, 0, 0, 0.5)");
check("颜色：alpha=1 收敛成 rgb", normalizeColor("rgba(10,20,30,1)") === "rgb(10, 20, 30)");
check("颜色：非法值拒绝", normalizeColor("red;position:fixed") === null);
check("颜色：引号注入拒绝", normalizeColor('rgb(1" onmouseover="alert(1)') === null);
check("颜色：空值拒绝", normalizeColor("") === null);

check("长度：补 px", normalizeLength("16") === "16px");
check("长度：保留单位", normalizeLength("1.5rem") === "1.5rem");
check("长度：pt 转 px", normalizeLength("12pt") === "16.0px");
check("长度：拒绝非法", normalizeLength("calc(100%)") === null);

check("行高：数字保留", normalizeLineHeight("1.75") === "1.75");
check("行高：超出范围 clamp", normalizeLineHeight("9") === "3");
check("行高：lower clamp", normalizeLineHeight("0.2") === "1");

check("间距：四值保留", normalizeSpacing("12px 16px 12px 16px") === "12px 16px 12px 16px");
check("间距：auto 支持", normalizeSpacing("0 auto") === "0px auto");
check("间距：超过四值拒绝", normalizeSpacing("1px 2px 3px 4px 5px") === null);

check("字体：等宽", (normalizeFontFamily("Menlo, monospace") ?? "").includes("SFMono"));
check("字体：衬线", (normalizeFontFamily("Georgia, serif") ?? "").includes("Georgia"));
check("字体：无衬线回落", (normalizeFontFamily("Arial") ?? "").includes("-apple-system"));

// —— 抽取：模拟公众号文章 ——
const articleHtml = `<!DOCTYPE html><html><head>
<style>
  .rich_media_content p { color: #4a4a4a; font-size: 15px; line-height: 1.8; margin: 0 0 20px; }
  .rich_media_content h2 { color: #1b5e20; font-size: 20px; border-left: 4px solid #2e7d32; padding-left: 10px; margin: 30px 0 14px; }
  .rich_media_content a { color: #1565c0; text-decoration: underline; }
</style>
<title>测试文章</title>
<meta name="description" content="描述文本" />
</head><body>
<div id="js_content" class="rich_media_content" style="background-color: #fbfdf9; color: #333; font-size: 16px; line-height: 1.75;">
  <h2 style="color:#1b5e20">标题</h2>
  <p style="color:#4a4a4a">正文段落一</p>
  <p>正文段落二</p>
  <blockquote style="background:#f1f8e9;border-left:3px solid #81c784;padding:10px 14px;">引用</blockquote>
  <pre style="background:#1e1e1e;color:#d4d4d4;padding:12px;border-radius:6px;">code</pre>
  <a href="#1">链接</a>
  <ul style="padding-left:28px"><li>项</li></ul>
  <table style="border-color:#c8e6c9"><tr><th style="background:#e8f5e9">表头</th></tr></table>
  <hr style="border-top:1px solid #c8e6c9" />
  <img src="x.png" style="max-width:100%;border-radius:8px;" />
</div>
<div id="activity-name">测试文章标题</div>
<div id="js_name">某公众号</div>
</body></html>`;

const tokens = extractThemeTokens(articleHtml);

check("抽取：页面背景", tokens.page.background === "#fbfdf9");
check("抽取：页面字号", tokens.page.fontSize === "16px");
check("抽取：H2 颜色来自行内样式", tokens.headings.h2.color === "#1b5e20");
check("抽取：H2 左边框", tokens.headings.h2.borderLeft === "4px solid #2e7d32");
check("抽取：H2 左内边距", tokens.headings.h2.paddingLeft === "10px");
check("抽取：段落多数票颜色", tokens.paragraph.color === "#4a4a4a");
// <style> 里的 p 规则显式写了 1.8，优先级高于页面容器的 1.75
check("抽取：段落行高", tokens.paragraph.lineHeight === "1.8");
check("抽取：引用背景", tokens.blockquote.background === "#f1f8e9");
check("抽取：引号左边框", tokens.blockquote.borderLeft === "3px solid #81c784");
check("抽取：代码块深色底", tokens.codeBlock.background === "#1e1e1e");
check("抽取：代码块圆角", tokens.codeBlock.borderRadius === "6px");
check("抽取：链接下划线", tokens.link.textDecoration === "underline");
check("抽取：链接颜色", tokens.link.color === "#1565c0");
check("抽取：列表缩进", tokens.list.paddingLeft === "28px");
check("抽取：表头背景", tokens.table.headerBackground === "#e8f5e9");
check("抽取：图片圆角", tokens.image.borderRadius === "8px");
const articleMeta = extractArticleMeta(articleHtml) ?? {
  title: "",
  author: "",
  description: "",
};
check("抽取：文章标题", articleMeta.title === "测试文章标题");
check("抽取：作者", articleMeta.author === "某公众号");
check("抽取：描述", articleMeta.description === "描述文本");

// 抽取结果必须能通过主题协议校验
const candidate = {
  schemaVersion: 1 as const,
  slug: "imported-test",
  name: "测试文章标题",
  description: "描述文本",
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
check("抽取结果通过主题协议校验", parsed.success);
if (!parsed.success) {
  for (const issue of parsed.error.issues) {
    console.log(" -", issue.path.join("."), issue.message);
  }
}

// —— section 排版：公众号最常见的形态 ——
const sectionHtml = `<div id="js_content" class="rich_media_content">
  <section style="margin:26px 0;padding:0 14px;font-size:15px;color:rgb(34,34,34);line-height:27px;">第一段文字</section>
  <section style="margin:26px 0;padding:0 14px;font-size:15px;color:rgb(34,34,34);line-height:27px;">第二段文字</section>
  <section style="margin:26px 0;padding:0 14px;font-size:15px;color:rgb(34,34,34);line-height:27px;">第三段文字</section>
  <h3 style="font-size:20px;font-weight:600;color:rgb(253,70,6);line-height:28px;margin:62px 0 26px;">标题</h3>
</div>`;
const sectionTokens = extractThemeTokens(sectionHtml);
check("section 排版：页面字号跟随块", sectionTokens.page.fontSize === "15px");
check("section 排版：页面行高跟随块", sectionTokens.page.lineHeight === "27px");
check("section 排版：页面颜色跟随块", sectionTokens.page.color === "rgb(34, 34, 34)");
check("section 排版：段落间距", sectionTokens.paragraph.margin === "26px 0px");
check("section 排版：H3 橙色", sectionTokens.headings.h3.color === "rgb(253, 70, 6)");
check("section 排版：H3 间距", sectionTokens.headings.h3.margin === "62px 0px 26px");

// 只有 p 的文章仍优先用 p
const pOnlyHtml = `<div id="js_content"><p style="font-size:17px;color:#111">a</p><p style="font-size:17px;color:#111">b</p><p style="font-size:17px;color:#111">c</p><section style="font-size:15px;color:#333">x</section></div>`;
const pOnlyTokens = extractThemeTokens(pOnlyHtml);
check("p 优先于 section", pOnlyTokens.paragraph.fontSize === "17px");

// 空 HTML 不应崩，且回落默认值
const emptyTokens = extractThemeTokens("<html><body></body></html>");
check("空文章回落到默认背景", emptyTokens.page.background === "#ffffff");
check("空文章段落有默认色", Boolean(emptyTokens.paragraph.color));

// 恶意样式不应进入 tokens
const evilHtml = `<div id="js_content" style="color: url(javascript:alert(1)); background: red; position: fixed">
<p style="color: expression(alert(1))">x</p></div>`;
const evilTokens = extractThemeTokens(evilHtml);
check("恶意颜色被丢弃", evilTokens.page.color !== "url(javascript:alert(1))");
check("恶意表达式被丢弃", evilTokens.paragraph.color !== "expression(alert(1))");
const evilParsed = themeInputSchema.safeParse({ ...candidate, tokens: evilTokens });
check("含恶意样式的抽取结果仍可通过校验（已净化）", evilParsed.success);

// —— 版本比较的稳定序列化 ——
// 键顺序不同不应被判定为「内容变化」
const a = { page: { color: "#333", background: "#fff" }, tags: ["x", "y"] };
const b = { tags: ["x", "y"], page: { background: "#fff", color: "#333" } };
check("stableStringify：键序无关", stableStringify(a) === stableStringify(b));
check(
  "stableStringify：值变化能识别",
  stableStringify(a) !== stableStringify({ ...a, tags: ["x"] }),
);
check(
  "stableStringify：嵌套数组顺序敏感",
  stableStringify({ list: [1, 2] }) !== stableStringify({ list: [2, 1] }),
);

// —— SemVer 比较（版本回退防护） ——
check("semver：相同版本为 0", compareSemver("1.0.0", "1.0.0") === 0);
check("semver：1.1.0 > 1.0.1", compareSemver("1.1.0", "1.0.1") > 0);
check("semver：1.0.1 < 1.1.0", compareSemver("1.0.1", "1.1.0") < 0);
check("semver：2.0.0 > 1.9.9", compareSemver("2.0.0", "1.9.9") > 0);
check("semver：1.10.0 > 1.9.0（按数字而非字典序）", compareSemver("1.10.0", "1.9.0") > 0);
check("semver：1.0.10 > 1.0.9", compareSemver("1.0.10", "1.0.9") > 0);

// —— 重复标签必须被拒绝 ——
const dupTags = JSON.parse(JSON.stringify(seedThemes[0]));
dupTags.tags = ["极简", "极简"];
check("重复标签被拒绝", !themeInputSchema.safeParse(dupTags).success);

const okTags = JSON.parse(JSON.stringify(seedThemes[0]));
okTags.tags = ["极简", "长文"];
check("不同标签通过", themeInputSchema.safeParse(okTags).success);

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
