import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const editor = "textarea[aria-label='Markdown 正文']";

const executablePath = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((candidate) => candidate && existsSync(candidate));

assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");

const riskyMarkdown = [
  "# 检查排版测试",
  "",
  "- 列表一",
  "- 列表二",
  "",
  "| 列一 | 列二 | 列三 | 列四 | 列五 | 列六 |",
  "| --- | --- | --- | --- | --- | --- |",
  "| 一段很长的单元格内容 | 二 | 三 | 四 | 五 | 六 |",
  "",
  "[示例链接](https://example.com/very/long/path)",
  "",
  "```js",
  'const veryLongVariableName = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";',
  "```",
].join("\n");

async function setEditor(page: import("puppeteer-core").Page, text: string) {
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

async function waitReady(page: import("puppeteer-core").Page) {
  await page.waitForFunction(
    (selector) => {
      const textarea = document.querySelector<HTMLTextAreaElement>(selector);
      return (
        textarea !== null &&
        !textarea.readOnly &&
        new URL(location.href).searchParams.get("local") !== null
      );
    },
    {},
    editor,
  );
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true });
  const context = await browser.createBrowserContext();
  await context.overridePermissions(new URL(base).origin, [
    "clipboard-read",
    "clipboard-write",
    "clipboard-sanitized-write",
  ]);

  try {
    const page = await context.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto(`${base}/`, { waitUntil: "load" });
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await waitReady(page);

    await setEditor(page, riskyMarkdown);
    await page.waitForFunction(
      () => document.querySelector(".theme-preview-content")?.textContent?.includes("检查排版测试"),
    );

    const checkButton = 'button[aria-label^="检查排版"]';
    await page.locator(checkButton).click();
    await page.waitForSelector("[role='dialog'][aria-label='发布前检查']");

    for (const kind of ["list", "table", "link", "code"]) {
      assert.ok(
        await page.evaluate(
          (value) => document.querySelector(`[data-publish-issue="${value}"]`) !== null,
          kind,
        ),
        `检查结果应包含 ${kind}`,
      );
    }

    // 点击表格问题：预览块高亮，编辑区光标定位到原表格。
    await page.locator("[data-publish-issue='table']").click();
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("aria-label") === "Markdown 正文" &&
        document.querySelectorAll("[data-publish-check]").length === 1,
    );
    const located = await page.evaluate(() => {
      const textarea = document.querySelector<HTMLTextAreaElement>(
        "textarea[aria-label='Markdown 正文']",
      );
      const selected = textarea ? textarea.value.slice(textarea.selectionStart, textarea.selectionEnd) : "";
      return {
        selected,
        highlighted: document.querySelector("[data-publish-check]")?.textContent ?? "",
      };
    });
    assert.ok(located.selected.length > 0, "定位后应选中 Markdown 原段");
    assert.ok(located.highlighted.includes("列一"), "定位后应高亮对应预览块");

    // 定位标记只存在于工作台 DOM，不能进入剪贴板。
    await page.locator("button::-p-text(复制到公众号)").click();
    await page.waitForFunction(() => document.body.innerText.includes("已复制"));
    const copiedHtml = await page.evaluate(async () => {
      const items = await navigator.clipboard.read();
      const html = items.find((item) => item.types.includes("text/html"));
      return html ? await (await html.getType("text/html")).text() : "";
    });
    assert.ok(copiedHtml.includes("检查排版测试"), "复制结果仍应包含正文");
    assert.ok(!copiedHtml.includes("data-publish-check"), "复制 HTML 不能带定位标记");

    // 修改正文后重新打开，问题清单要跟着更新。
    await setEditor(page, "# 无风险\n\n只有一段普通正文。");
    await page.waitForFunction(() =>
      document
        .querySelector(".theme-preview-content")
        ?.textContent?.includes("只有一段普通正文"),
    );
    await page.locator(checkButton).click();
    await page.waitForFunction(
      () =>
        document
          .querySelector("button[aria-label^='检查排版']")
          ?.getAttribute("aria-label")
          ?.includes("0 项") === true,
    );
    assert.equal(
      await page.evaluate(
        () => document.querySelectorAll("[data-publish-issue]").length,
      ),
      0,
      "正文改成普通段落后，检查项应清零",
    );
    await page.keyboard.press("Escape");

    // 390px 下检查面板不能顶出视口。
    await page.setViewport({ width: 390, height: 844 });
    await setEditor(page, riskyMarkdown);
    await page.waitForFunction(() =>
      document
        .querySelector(".theme-preview-content")
        ?.textContent?.includes("检查排版测试"),
    );
    await page.locator(checkButton).click();
    const panelBox = await page.evaluate(() => {
      const panel = document.querySelector("[role='dialog'][aria-label='发布前检查']");
      if (!panel) return null;
      const rect = panel.getBoundingClientRect();
      return { left: rect.left, right: rect.right };
    });
    assert.ok(
      panelBox && panelBox.left >= 0 && panelBox.right <= 390,
      `390px 下检查面板应完整可见，实际 ${JSON.stringify(panelBox)}`,
    );

    console.log(
      "PASS 发布前检查：列表/宽表格/外链/长代码提示、定位原段、复制不带标记、正文变化更新、390px 不溢出",
    );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
