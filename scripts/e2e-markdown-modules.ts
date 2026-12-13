import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer, { type Page } from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const editor = "textarea[aria-label='Markdown 正文']";
const moduleTrigger = "button[aria-label='可复用模块']";

const executablePath = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((candidate) => candidate && existsSync(candidate));

assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");

async function setEditor(page: Page, text: string) {
  await page.evaluate(
    ({ selector, value }) => {
      const textarea = document.querySelector<HTMLTextAreaElement>(selector);
      if (!textarea) throw new Error("找不到正文编辑框");
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set;
      setter?.call(textarea, value);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    },
    { selector: editor, value: text },
  );
}

async function selectRange(page: Page, start: number, end: number) {
  await page.evaluate(
    ({ selector, start: from, end: to }) => {
      const textarea = document.querySelector<HTMLTextAreaElement>(selector);
      if (!textarea) throw new Error("找不到正文编辑框");
      textarea.focus();
      textarea.setSelectionRange(from, to);
      textarea.dispatchEvent(new Event("select", { bubbles: true }));
      textarea.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Shift" }));
    },
    { selector: editor, start, end },
  );
}

async function editorValue(page: Page) {
  return page.$eval(editor, (element) => (element as HTMLTextAreaElement).value);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true });
  const context = await browser.createBrowserContext();

  try {
    const page = await context.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto(`${base}/`, { waitUntil: "load" });
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await page.waitForFunction(
      (selector) => {
        const textarea = document.querySelector<HTMLTextAreaElement>(selector);
        return textarea !== null && !textarea.readOnly;
      },
      {},
      editor,
    );

    const first = [
      "# 模块测试",
      "",
      "第一段普通正文。",
      "",
      "## 可复用卡片",
      "",
      "这是模块里的第一行。",
      "这是模块里的第二行。",
      "",
      "模块之后的内容。",
    ].join("\n");
    await setEditor(page, first);
    await page.waitForFunction(
      () => document.querySelector(".theme-preview-content")?.textContent?.includes("模块测试"),
    );

    const start = first.indexOf("## 可复用卡片");
    const end = first.indexOf("\n\n模块之后");
    assert.ok(start >= 0 && end > start);
    await selectRange(page, start, end);

    await page.locator(moduleTrigger).click();
    await page.waitForSelector("[role='dialog'][aria-label='可复用模块']");
    assert.equal(
      await page.$eval("input[aria-label='模块名称']", (input) => (input as HTMLInputElement).value),
      "可复用卡片",
      "模块名应从选中内容的首行推导",
    );
    await page.locator("input[aria-label='模块名称']").fill("卡片模块");
    await page.locator("button::-p-text(保存选中)").click();
    await page.waitForFunction(() =>
      localStorage.getItem("inkset:markdown-modules")?.includes("卡片模块"),
    );
    const stored = JSON.parse(
      (await page.evaluate(() => localStorage.getItem("inkset:markdown-modules"))) ?? "[]",
    );
    assert.ok(stored[0].markdown.includes("这是模块里的第一行"), "选中正文应完整保存");

    await page.keyboard.press("Escape");
    const second = ["# 第二篇", "", "正文开头。", "", "正文结尾。"].join("\n");
    await setEditor(page, second);
    await page.waitForFunction(
      () => document.querySelector(".theme-preview-content")?.textContent?.includes("第二篇"),
    );
    const insertAt = second.indexOf("正文结尾");
    await selectRange(page, insertAt, insertAt);

    await page.locator(moduleTrigger).click();
    await page.waitForSelector("[role='dialog'][aria-label='可复用模块']");
    await page.locator("button::-p-text(卡片模块)").click();
    await page.waitForFunction((selector) => {
      const value = document.querySelector<HTMLTextAreaElement>(selector)?.value ?? "";
      return value.includes("## 可复用卡片") && value.includes("正文结尾");
    }, {}, editor);
    const inserted = await editorValue(page);
    assert.ok(
      inserted.indexOf("## 可复用卡片") < inserted.indexOf("正文结尾"),
      "模块应插在光标位置之前",
    );
    assert.ok(
      inserted.includes("正文开头。\n\n## 可复用卡片"),
      "插入模块前应自动补空行",
    );

    // 插入走整篇替换链路，现有撤销按钮能回退。
    await page.locator("button[aria-label='撤销整篇替换']").click();
    await page.waitForFunction(
      ({ selector, expected }) =>
        (document.querySelector(selector) as HTMLTextAreaElement)?.value === expected,
      {},
      { selector: editor, expected: second },
    );

    // 刷新后模块还在；390px 面板不溢出。
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(
      (selector) => {
        const textarea = document.querySelector<HTMLTextAreaElement>(selector);
        return textarea !== null && !textarea.readOnly;
      },
      {},
      editor,
    );
    await page.setViewport({ width: 390, height: 844 });
    await page.locator(moduleTrigger).click();
    await page.waitForSelector("[role='dialog'][aria-label='可复用模块']");
    const panelBox = await page.evaluate(() => {
      const panel = document.querySelector("[role='dialog'][aria-label='可复用模块']");
      if (!panel) return null;
      const rect = panel.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    });
    assert.ok(
      panelBox && panelBox.left >= 0 && panelBox.right <= 390 && panelBox.top >= 0,
      `390px 下模块面板应完整可见，实际 ${JSON.stringify(panelBox)}`,
    );
    assert.ok(
      await page.evaluate(() =>
        [...document.querySelectorAll("button")].some((button) =>
          button.textContent?.includes("卡片模块"),
        ),
      ),
      "刷新后模块仍在列表里",
    );

    await page.locator("button[aria-label='删除模块 卡片模块']").click();
    await page.waitForFunction(
      () => !localStorage.getItem("inkset:markdown-modules")?.includes("卡片模块"),
    );

    console.log(
      "PASS 可复用模块：选中保存、自动命名、插入补空行、撤销回退、刷新保留、390px 面板与删除",
    );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
