import { countWords } from "../src/lib/word-count";
import {
  formatBoxSpacing,
  parseBoxSpacing,
  type BoxSpacing,
} from "../src/lib/box-spacing";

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

// 回归：两值写法改下边距必须真的改到底部
const twoBottom: BoxSpacing = { ...two, bottom: "40px" };
check("2 值改下边距", formatBoxSpacing(twoBottom) === "10px 20px 40px");
const twoTop: BoxSpacing = { ...two, top: "0px" };
check("2 值改上边距", formatBoxSpacing(twoTop) === "0px 20px 10px");

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
