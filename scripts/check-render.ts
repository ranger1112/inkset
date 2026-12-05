import { css, renderMarkdown } from "../src/lib/render";
import { SAMPLE_MARKDOWN } from "../src/lib/sample";
import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";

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

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
