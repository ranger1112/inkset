import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { load } from "cheerio";
import puppeteer, { type Browser } from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const slug = "vermilion-seal";
const rules = [
  ["额度用尽且厂商给了重置时间", "暂停到重置为止。"],
  ["限流且带 `Retry-After`", "暂停到该时间。"],
  ["余额不足", "先停 30 分钟，再次出现依次 2 小时、8 小时、1 天、3 天、1 周。"],
  ["ChatGPT 账号额度用尽", "优先用厂商重置时间；没有就用窗口刷新；都没有则停 5 小时。"],
  ["其他失败", "先停 1 分钟，重复出现翻倍，最多 10 分钟（限流最多 30 分钟）。"],
];
const markdown = [
  "## 429 的暂停规则", "", ...rules.map(([title, detail]) => `- **${title}**：${detail}`), "",
  "3. **先做**：检查", "   - 子项", "4. [x] 完成", "", "另一组", "",
  "0. 从零开始", "1. 下一项", "", "段落和换行", "",
  "- **多段**：首段", "", "  第二段。", "", "- 作者手动  ", "  换行。", "",
  "- **示例**：保留代码", "  ```text", "  a  b", "  c", "  ```", "", "结束。",
].join("\n");
const normalize = (s: string) => s.replaceAll("\u00a0", " ").replace(/\r\n/g, "\n");

async function checkCopy(browser: Browser, fallback: boolean) {
  const context = await browser.createBrowserContext();
  try {
    await context.overridePermissions(new URL(base).origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
    const page = await context.newPage();
    await page.evaluateOnNewDocument((text, slug, fallback) => {
      localStorage.setItem(`inkset:draft:${slug}`, text);
      if (fallback) Object.defineProperty(window, "ClipboardItem", { value: undefined });
    }, markdown, slug, fallback);
    await page.goto(`${base}/typeset/${slug}`, { waitUntil: "load" });
    await page.waitForFunction(() => [...document.querySelectorAll("ul > li")].some(li => li.textContent.includes("额度用尽且厂商给了重置时间")));
    await page.locator("button::-p-text(复制到公众号)").click();
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some(b => b.textContent.includes("列表已转为段落")));

    // 真正按下粘贴快捷键，从浏览器交给接收方的事件中读取两种 MIME。
    await page.evaluate(() => {
      const target = document.createElement("div");
      target.id = "paste-target";
      target.contentEditable = "true";
      target.addEventListener("paste", event => {
        target.dataset.html = event.clipboardData?.getData("text/html");
        target.dataset.plain = event.clipboardData?.getData("text/plain");
        event.preventDefault();
      }, { once: true });
      document.body.append(target);
      target.focus();
    });
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.down(modifier);
    await page.keyboard.press("v");
    await page.keyboard.up(modifier);
    const target = await page.waitForSelector("#paste-target[data-html][data-plain]");
    assert.ok(target);
    const { html, plain } = await target.evaluate(el => ({ html: el.getAttribute("data-html"), plain: el.getAttribute("data-plain") }));
    assert.ok(html && plain);
    const $ = load(html);
    assert.equal($("ul, ol, li").length, 0, "微信剪贴板中的要点应使用带文字标记的段落");
    const rows = $("p").map((_, row) => normalize($(row).text()).trim()).get();
    const expected = rules.map(([label, detail]) => `• ${label.replaceAll("`", "")}：${detail}`);
    const plainLines = normalize(plain).split("\n").map(line => line.trim());
    for (const [i, text] of expected.entries()) {
      const row = $("p").filter((_, el) => normalize($(el).text()).trim() === text);
      assert.equal(row.length, 1, `第 ${i + 1} 条标题和说明应同属一个段落`);
      assert.equal(row.find("br, p, section, div").length, 0);
      assert.equal(row.find("strong").text(), rules[i][0].replaceAll("`", ""));
      assert.equal(plainLines.filter(line => line === text).length, 1);
      if (i === 1) assert.equal(row.find("strong span[style]").text(), "Retry-After");
    }
    for (const row of ["3. 先做：检查", "• 子项", "4. ☑ 完成", "0. 从零开始", "1. 下一项", "• 多段：首段", "第二段。", "• 示例：保留代码"]) {
      assert.ok(rows.includes(row), `缺少正确的段落 ${row}`);
      assert.ok(plainLines.includes(row), `纯文本缺少 ${row}`);
    }
    assert.ok(rows.indexOf("3. 先做：检查") < rows.indexOf("• 子项") && rows.indexOf("• 子项") < rows.indexOf("4. ☑ 完成"));
    assert.equal($("p").filter((_, el) => $(el).text().includes("作者手动")).find("br").length, 1);
    assert.ok(normalize(plain).includes("• 作者手动\n换行。"));
    assert.equal($("pre code").text().trimEnd(), "a  b\nc");
    assert.ok(normalize(plain).includes("a  b\nc"));
    assert.deepEqual(plainLines.filter(line => line.startsWith("• ")).slice(0, 5), expected);

    // 接收区较宽时五个冒号紧接标题；窄屏的长说明仍可按栏宽自然折行。
    const geometry = await target.evaluate((el, fragment) => {
      const receiver = el as HTMLDivElement;
      receiver.style.cssText = "position:fixed;left:0;top:0;width:760px;background:white";
      receiver.innerHTML = fragment;
      const paragraphs = [...receiver.querySelectorAll("p")];
      const lines = paragraphs.filter(p => p.textContent.trimStart().startsWith("•")).slice(0, 5);
      const [parentLeft, childLeft] = ["3. 先做：检查", "• 子项"].map(text => {
        const p = paragraphs.find(p => p.textContent.replace(/\s+/g, " ").trim() === text);
        if (!p) throw new Error(`找不到段落 ${text}`);
        const content = document.createRange();
        content.selectNodeContents(p);
        return content.getBoundingClientRect().left;
      });
      const nestedIndent = childLeft - parentLeft;
      const sameLine = lines.map(p => {
        const texts = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        for (let node = texts.nextNode(); node; node = texts.nextNode()) {
          const offset = node.textContent?.indexOf("：") ?? -1;
          if (offset < 0) continue;
          const title = p.querySelector("strong");
          if (!title) return false;
          const colon = document.createRange();
          colon.setStart(node, offset);
          colon.setEnd(node, offset + 1);
          return Math.abs(title.getBoundingClientRect().top - colon.getBoundingClientRect().top) < 8;
        }
        return false;
      });
      receiver.style.width = "225px";
      const longRow = lines[2];
      return { sameLine, nestedIndent, wraps: longRow.offsetHeight > parseFloat(getComputedStyle(longRow).lineHeight) * 1.5 };
    }, html);
    assert.ok(geometry.nestedIndent > 0, "子列表段落需要比父列表多一级缩进");
    assert.deepEqual(geometry.sameLine, Array(5).fill(true));
    assert.equal(geometry.wraps, true);
    console.log(`PASS ${fallback ? "兼容复制" : "ClipboardItem"} 的真实粘贴事件：五条规则、有序编号、子列表、任务、自然段、显式换行和代码块`);
  } finally {
    await context.close();
  }
}

async function main() {
  const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium",
    "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find(p => p && existsSync(p));
  assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");
  const browser = await puppeteer.launch({ executablePath, headless: true });
  try {
    await checkCopy(browser, false);
    await checkCopy(browser, true);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
