import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const executablePath = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((candidate) => candidate && existsSync(candidate));

assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true });
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  try {
    await page.setViewport({ width: 1500, height: 1000 });
    await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await page.waitForFunction(
      () => document.querySelector("textarea[aria-label='Markdown 正文']") !== null,
    );

    const style = await page.$eval("textarea[aria-label='Markdown 正文']", (element) => {
      const computed = getComputedStyle(element);
      return { cursor: computed.cursor, caretColor: computed.caretColor };
    });
    assert.ok(
      style.cursor.includes("data:image/svg+xml"),
      `编辑器应使用带描边的可见 I-beam，实际 ${style.cursor}`,
    );
    assert.ok(style.cursor.endsWith(", text"), "自定义光标应保留 text 兜底");
    assert.equal(style.caretColor, "rgb(217, 68, 38)", "插入符应使用朱砂色");

    await page.mouse.click(220, 220);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const focus = await page.evaluate(() => ({
      active: document.activeElement?.getAttribute("aria-label"),
      shadow: getComputedStyle(
        document.querySelector("textarea[aria-label='Markdown 正文']")!,
      ).boxShadow,
    }));
    assert.equal(focus.active, "Markdown 正文");
    assert.notEqual(focus.shadow, "none", "编辑区聚焦时应出现可见内描边");

    // 模拟浏览器漏发 pointerup 后残留的全局光标，下一次指针移动必须自愈
    await page.evaluate(() => {
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      window.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
    });
    assert.deepEqual(
      await page.evaluate(() => ({
        cursor: document.body.style.cursor,
        userSelect: document.body.style.userSelect,
      })),
      { cursor: "", userSelect: "" },
      "非拖拽状态下的指针移动应清掉残留光标",
    );

    // 正常拖拽后仍需还原
    const divider = await page.$eval(
      '[role="separator"][aria-label="调整预览栏宽度"]',
      (element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      },
    );
    await page.mouse.move(divider.x + 2, divider.y + 300);
    await page.mouse.down();
    await page.mouse.move(divider.x - 80, divider.y + 300, { steps: 4 });
    await page.mouse.up();
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.deepEqual(
      await page.evaluate(() => ({
        cursor: document.body.style.cursor,
        userSelect: document.body.style.userSelect,
      })),
      { cursor: "", userSelect: "" },
      "正常拖拽结束后应恢复光标和选择",
    );

    console.log("PASS 编辑区可见 I-beam、朱砂插入符、聚焦内描边、残留光标自愈");
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
