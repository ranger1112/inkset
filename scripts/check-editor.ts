import { countWords } from "../src/lib/word-count";
import {
  effectiveBlockSpacing,
  formatBoxSpacing,
  normalizeLength,
  normalizeLengthList,
  parseBoxSpacing,
  scaleSpacingLength,
  withBoxSpacingEdge,
  withUniformBlockSpacing,
  type BoxSpacing,
} from "../src/lib/box-spacing";
import { applyBodyStyle, resolveBodyStyle } from "../src/lib/body-style";
import { seedThemes } from "../src/lib/themes";
import { tokensSchema, type ThemeTokens } from "../src/lib/theme-schema";
import { getRegionSpacing, SPACING_REGIONS, updateRegionSpacing, type SpacingRegion } from "../src/lib/region-spacing";

/** 便捷断言：tokens 是否符合协议 */
function tokensSchemaSafeParse(value: unknown): boolean {
  return tokensSchema.safeParse(value).success;
}

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

// ── 字数统计 ──────────────────────────────────────────────
check("纯中文按字符计", countWords("你好世界") === 4);
check(
  "中文 2000 字不再是 1",
  countWords("中".repeat(2000)) === 2000,
);
check("英文按词计", countWords("hello world") === 2);
check("中英混排相加", countWords("你好 hello world") === 4);
check("空串为 0", countWords("") === 0);
check("只有空白为 0", countWords("   \n\t ") === 0);
check("围栏代码块不计入", countWords("正文\n```js\nconst x = 1;\n```") === 2);
check("行内代码计入", countWords("用 `useState` 就行") === 4);
check("Markdown 标记不计入", countWords("## 标题\n\n- 项目") === 4);
check("图片只计 alt 文本", countWords("![示意图](a.png)") === 3);
check("链接只计文字", countWords("[点这里](https://a.b)") === 3);
check("数字算一个词", countWords("2026 年") === 2);
check("带连字符英文算一个词", countWords("state-of-the-art") === 1);
check("标点不算字", countWords("你好，世界！") === 4);

// ── CSS 间距简写 ──────────────────────────────────────────
const fallback: BoxSpacing = { top: "0", right: "0", bottom: "16px", left: "0" };

const one = parseBoxSpacing("10px", fallback);
check(
  "1 值四边相同",
  one.top === "10px" && one.right === "10px" && one.bottom === "10px" && one.left === "10px",
);

const two = parseBoxSpacing("10px 20px", fallback);
check(
  "2 值上下 / 左右",
  two.top === "10px" && two.bottom === "10px" && two.right === "20px" && two.left === "20px",
);

const three = parseBoxSpacing("10px 20px 30px", fallback);
check(
  "3 值上 / 左右 / 下",
  three.top === "10px" && three.right === "20px" && three.bottom === "30px" && three.left === "20px",
);

const four = parseBoxSpacing("1px 2px 3px 4px", fallback);
check(
  "4 值上右下左",
  four.top === "1px" && four.right === "2px" && four.bottom === "3px" && four.left === "4px",
);

check("空值回落", JSON.stringify(parseBoxSpacing("", fallback)) === JSON.stringify(fallback));
check("非法值数回落", JSON.stringify(parseBoxSpacing("1px 2px 3px 4px 5px", fallback)) === JSON.stringify(fallback));

check("四值全等压成 1 值", formatBoxSpacing(one) === "10px");
check("上下相等左右相等压成 2 值", formatBoxSpacing(two) === "10px 20px");
check("左右相等压成 3 值", formatBoxSpacing(three) === "10px 20px 30px");
check("全不等保留 4 值", formatBoxSpacing(four) === "1px 2px 3px 4px");

const fallbackBefore = JSON.stringify(fallback);
const parsedFallback = parseBoxSpacing(undefined, fallback);
parsedFallback.top = "99px";
check("缺省解析返回副本，不污染 fallback", JSON.stringify(fallback) === fallbackBefore);
for (const shorthand of ["10px", "10px auto", "10px auto 3em", "10px auto 3em 4rem"]) {
  for (const edge of ["top", "bottom"] as const) {
    const expected = { ...parseBoxSpacing(shorthand, fallback), [edge]: "1.25rem" };
    const result = withBoxSpacingEdge(shorthand, fallback, edge, "1.25rem");
    check(
      `单边更新保留其它三边：${shorthand} / ${edge}`,
      JSON.stringify(parseBoxSpacing(result, fallback)) === JSON.stringify(expected),
    );
  }
}
check(
  "单边更新只给新值补单位，保留旧单位和 auto",
  withBoxSpacingEdge("4px auto 6em 12%", fallback, "bottom", "2.5") ===
    "4px auto 2.5px 12%",
);
check(
  "缺省单边更新不污染 fallback",
  withBoxSpacingEdge(undefined, fallback, "bottom", "0") === "0" &&
    JSON.stringify(fallback) === fallbackBefore,
);

for (const [input, half] of [
  ["8px", "4px"], ["1.25em", "0.63em"], ["-1.25rem", "-0.62rem"],
  ["3.33%", "1.67%"], ["0px", "0px"],
]) {
  check(`段落旧长度折半：${input}`, scaleSpacingLength(input, 0.5) === half);
}
for (const value of ["auto", "0", "12", "2vh", "2vw", ".5em", "+2rem"]) {
  check(`段落不支持的长度格式保持原值：${value}`, scaleSpacingLength(value, 0.5) === value);
}

// 回归：两值写法改下边距必须真的改到底部
const twoBottom: BoxSpacing = { ...two, bottom: "40px" };
check("2 值改下边距", formatBoxSpacing(twoBottom) === "10px 20px 40px");
const twoTop: BoxSpacing = { ...two, top: "0px" };
check("2 值改上边距", formatBoxSpacing(twoTop) === "0px 20px 10px");

// ── 裸数字补单位（CSS 只认 0 不带单位）────────────────────
check("裸数字补 px", normalizeLength("12") === "12px");
check("小数补 px", normalizeLength("1.5") === "1.5px");
check("负数补 px", normalizeLength("-4") === "-4px");
check("0 保持裸写", normalizeLength("0") === "0");
check("0px 原样保留", normalizeLength("0px") === "0px");
check("已带单位不动", normalizeLength("2em") === "2em");
check("百分比不动", normalizeLength("50%") === "50%");
check("空串原样", normalizeLength("") === "");
check("带空格先 trim", normalizeLength("  12  ") === "12px");

check("间距列表逐个补单位", normalizeLengthList("12 0 20px") === "12px 0 20px");
check("间距列表全裸数字", normalizeLengthList("10 20") === "10px 20px");
check("间距列表全 0", normalizeLengthList("0 0 0 0") === "0 0 0 0");
check("间距列表混合", normalizeLengthList("1.5em 0 12") === "1.5em 0 12px");

// 段间距的完整回归：种子是 "0 0 20px"，改上边距为 12
const marginStart = parseBoxSpacing("0 0 20px", {
  top: "0",
  right: "0",
  bottom: "16px",
  left: "0",
});
marginStart.top = normalizeLength("12");
const marginResult = normalizeLengthList(formatBoxSpacing(marginStart));
check("段间距改上边距产出合法 CSS", marginResult === "12px 0 20px");
check(
  "合法 CSS 能通过协议校验",
  (() => {
    const t = JSON.parse(JSON.stringify(seedThemes[0].tokens));
    t.paragraph.margin = marginResult;
    return tokensSchemaSafeParse(t);
  })(),
);

// ── 段间距：折叠语义下的单值控件 ──────────────────────────
const FALLBACK: BoxSpacing = { top: "0", right: "0", bottom: "16px", left: "0" };

check(
  "显示值取上下较大者（上 10 / 下 20 → 20）",
  effectiveBlockSpacing("10px 0 20px", FALLBACK) === "20px",
);
check(
  "显示值取上下较大者（上 40 / 下 20 → 40）",
  effectiveBlockSpacing("40px 0 20px", FALLBACK) === "40px",
);
check("上下相等时显示该值", effectiveBlockSpacing("30px 0 30px", FALLBACK) === "30px");
check("单值 margin 正常显示", effectiveBlockSpacing("24px", FALLBACK) === "24px");
check("空值回落", effectiveBlockSpacing(undefined, FALLBACK) === "16px");

// 写入：一个值同时落到上下两边，折叠后仍是这个值
const written = withUniformBlockSpacing("10px 0 20px", FALLBACK, "48");
check("写入后上下一致", written === "48px 0");
check("写入值是合法 CSS", /^-?\d/.test(written));
check(
  "写入后折叠出的间距就是输入值",
  effectiveBlockSpacing(written, FALLBACK) === "48px",
);
check(
  "写入保留左右边距",
  withUniformBlockSpacing("0 8px 20px", FALLBACK, "30") === "30px 8px",
);
check("输入 0 保持裸写", withUniformBlockSpacing("10px 0 20px", FALLBACK, "0") === "0");

// 往返：任何合法值写进去，读出来都一致
for (const v of ["8", "24px", "1.5em", "0"]) {
  const round = effectiveBlockSpacing(
    withUniformBlockSpacing("0 0 16px", FALLBACK, v),
    FALLBACK,
  );
  const expected = v === "0" ? "0" : v.includes("px") || v.includes("em") ? v : `${v}px`;
  check(`往返一致：${v} → ${round}`, round === expected);
}

// ── 区域上下间距：读取实际值，只写指定边 ──────────────────
const regionTokens = structuredClone(seedThemes[0].tokens);
const regionShorthands = [
  ["8px", "4px", "4px"],
  ["8px auto", "4px", "4px"],
  ["8px auto 24px", "4px", "12px"],
  ["8px auto 24px 3rem", "4px", "12px"],
] as const;
for (const [margin, top, bottom] of regionShorthands) {
  const tokens = { ...regionTokens, paragraph: { ...regionTokens.paragraph, margin } };
  check(
    `段落显示实际半值：${margin}`,
    JSON.stringify(getRegionSpacing(tokens, "paragraph")) === JSON.stringify({ top, bottom }),
  );
}

function spacingGroup(tokens: ThemeTokens, region: SpacingRegion) {
  switch (region) {
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
      return tokens.headings[region];
    default:
      return tokens[region];
  }
}

for (const { id } of SPACING_REGIONS) {
  const tokens = structuredClone(regionTokens);
  const field = id === "page" ? "padding" : "margin";
  spacingGroup(tokens, id)[field] = "8px auto 24px 3rem";
  const original = JSON.stringify(tokens);
  check(
    `${id} 读取对应的间距字段`,
    JSON.stringify(getRegionSpacing(tokens, id)) === JSON.stringify({
      top: id === "paragraph" ? "4px" : "8px",
      bottom: id === "paragraph" ? "12px" : "24px",
    }),
  );
  for (const edge of ["top", "bottom"] as const) {
    const next = updateRegionSpacing(tokens, id, edge, "1.25em");
    const expected = structuredClone(tokens);
    const before = parseBoxSpacing(spacingGroup(tokens, id)[field], fallback);
    const after = { ...before, [edge]: id === "paragraph" ? "2.5em" : "1.25em" };
    spacingGroup(expected, id)[field] = formatBoxSpacing(after);
    check(`${id} 只更新 ${edge}，保留其它 token`, JSON.stringify(next) === JSON.stringify(expected));
    check(`${id} 单边更新不修改入参`, JSON.stringify(tokens) === original);
    check(`${id} 单边值可往返读取`, getRegionSpacing(next, id)[edge] === "1.25em");
    check(`${id} 单边更新通过协议校验`, tokensSchemaSafeParse(next));
  }
}

const absentSpacing = structuredClone(regionTokens);
for (const { id } of SPACING_REGIONS) {
  delete spacingGroup(absentSpacing, id)[id === "page" ? "padding" : "margin"];
}
const absentBefore = JSON.stringify(absentSpacing);
for (const { id } of SPACING_REGIONS) {
  const defaultValue = id === "codeBlock" || id === "table" ? "20px" : "0";
  check(
    `${id} 缺省读取与旧渲染语义相同`,
    JSON.stringify(getRegionSpacing(absentSpacing, id)) ===
      JSON.stringify({ top: defaultValue, bottom: defaultValue }),
  );
  const next = updateRegionSpacing(absentSpacing, id, "top", "0");
  const expected = structuredClone(absentSpacing);
  spacingGroup(expected, id)[id === "page" ? "padding" : "margin"] =
    id === "codeBlock" || id === "table" ? "0 0 20px" : "0";
  check(`${id} 缺省时仅补写被编辑的字段`, JSON.stringify(next) === JSON.stringify(expected));
}
check("读取和单边更新均不为原 tokens 补默认值", JSON.stringify(absentSpacing) === absentBefore);

for (const [value, writtenValue, renderedValue] of [
  ["0", "0", "0"], ["2.5", "5px", "2.5px"], ["1.25px", "2.5px", "1.25px"],
  ["1.25em", "2.5em", "1.25em"], ["1.25rem", "2.5rem", "1.25rem"],
  ["2.5%", "5%", "2.5%"], ["3vh", "3vh", "3vh"],
] as const) {
  const next = updateRegionSpacing(absentSpacing, "paragraph", "bottom", value);
  check(
    `段落新单边值按旧规则乘二：${value}`,
    next.paragraph.margin === `0 0 ${writtenValue}` ||
      (writtenValue === "0" && next.paragraph.margin === "0"),
  );
  check(`段落新单边值还原显示：${value}`, getRegionSpacing(next, "paragraph").bottom === renderedValue);
}

for (const region of ["page", "paragraph"] as const) {
  for (const tokens of [regionTokens, absentSpacing]) {
    for (const edge of ["top", "bottom"] as const) {
      for (const value of ["auto", " auto ", "AUTO", "-1", "-0.5px", "-1.25em", "-3rem", "-.5px", "-2%", "-1vh", "-1vw"]) {
        check(
          `${region} 拒绝新增无效 padding：${edge}=${value}`,
          updateRegionSpacing(tokens, region, edge, value) === tokens,
        );
      }
    }
  }
  const legacy = structuredClone(regionTokens);
  const field = region === "page" ? "padding" : "margin";
  legacy[region][field] = "auto auto -4px 2rem";
  const legacyBefore = JSON.stringify(legacy);
  check(
    `${region} 仍原样读取旧 auto 和负数`,
    JSON.stringify(getRegionSpacing(legacy, region)) ===
      JSON.stringify({ top: "auto", bottom: region === "paragraph" ? "-2px" : "-4px" }),
  );
  check(
    `${region} 有效编辑保留另一边旧值`,
    updateRegionSpacing(legacy, region, "top", "3px")[region][field] ===
      `${region === "paragraph" ? "6px" : "3px"} auto -4px 2rem`,
  );
  check(`${region} 读取和编辑不重写旧 tokens`, JSON.stringify(legacy) === legacyBefore);
  for (const value of ["0", "-0px", "2.5em"]) {
    check(
      `${region} 仍接受非负 padding：${value}`,
      getRegionSpacing(updateRegionSpacing(regionTokens, region, "top", value), region).top ===
        (region === "paragraph" && value === "-0px" ? "0px" : value),
    );
  }
}
for (const { id } of SPACING_REGIONS) {
  if (id === "page" || id === "paragraph") continue;
  for (const edge of ["top", "bottom"] as const) {
    for (const value of ["auto", "-1.25rem"]) {
      check(
        `${id} 外边距仍允许 ${edge}=${value}`,
        getRegionSpacing(updateRegionSpacing(regionTokens, id, edge, value), id)[edge] === value,
      );
    }
  }
}

for (const region of ["codeBlock", "table"] as const) {
  for (const value of ["0", "1.25em 0 2.5rem", "4px auto 8px auto"]) {
    const tokens = structuredClone(regionTokens);
    tokens[region].margin = value;
    check(`协议接受 ${region}.margin=${value}`, tokensSchemaSafeParse(tokens));
  }
  for (const value of ["0;position:fixed", '0\" onmouseover=\"alert(1)', "url(javascript:alert(1))", "1px 2px 3px 4px 5px"]) {
    const tokens = structuredClone(regionTokens);
    tokens[region].margin = value;
    check(`协议拒绝 ${region} 非法 margin：${value}`, !tokensSchemaSafeParse(tokens));
  }
}

// ── 正文字号：段落覆盖 page 的回归 ────────────────────────
const base = JSON.parse(JSON.stringify(seedThemes[0].tokens));

// 种子里 paragraph.fontSize 写死了 16px，page 的 16px 被覆盖
check(
  "合成值优先取段落",
  resolveBodyStyle({ ...base, page: { ...base.page, fontSize: "20px" } }).fontSize ===
    base.paragraph.fontSize,
);

const removedParagraphSize = JSON.parse(JSON.stringify(base));
delete removedParagraphSize.paragraph.fontSize;
check(
  "段落没写字号时回落到 page",
  resolveBodyStyle(removedParagraphSize).fontSize === base.page.fontSize,
);

// 核心回归：改字号必须同时写两层，否则正文不动
const resized = applyBodyStyle(base, { fontSize: "18px" });
check("改字号写入 page", resized.page.fontSize === "18px");
check("改字号同步写入 paragraph", resized.paragraph.fontSize === "18px");
check(
  "改完字号后合成值就是新值",
  resolveBodyStyle(resized).fontSize === "18px",
);

// 行高与颜色同一个坑
const restyled = applyBodyStyle(base, { lineHeight: "1.6", color: "#112233" });
check("改行高写入两层", restyled.page.lineHeight === "1.6" && restyled.paragraph.lineHeight === "1.6");
check("改颜色写入两层", restyled.page.color === "#112233" && restyled.paragraph.color === "#112233");
check("合成行高正确", resolveBodyStyle(restyled).lineHeight === "1.6");
check("合成颜色正确", resolveBodyStyle(restyled).color === "#112233");

// 不该动的东西不能被顺手改掉
check("改字号不动背景", resized.page.background === base.page.background);
check("改字号不动段间距", resized.paragraph.margin === base.paragraph.margin);
check("改字号不动其它元素", JSON.stringify(resized.headings) === JSON.stringify(base.headings));

// 纯函数：不能原地改入参（组件里直接拿 tokens 传进来）
check("applyBodyStyle 不修改入参", base.page.fontSize === seedThemes[0].tokens.page.fontSize);

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
