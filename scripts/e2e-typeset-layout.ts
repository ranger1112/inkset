import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer, { type Browser, type BrowserContext, type Page } from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const slug = "vermilion-seal";

const executablePath = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((candidate) => candidate && existsSync(candidate));

assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");

async function open(browser: Browser, width: number, height: number) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height });
  await page.goto(`${base}/typeset/${slug}`, { waitUntil: "load" });
  await page.waitForFunction(
    () => document.querySelector("textarea[aria-label='Markdown 正文']") !== null,
  );
  return { context, page };
}

async function close(context: BrowserContext, page: Page) {
  await page.close().catch(() => undefined);
  await context.close();
}

async function columns(page: Page) {
  return page.$eval(".typeset-grid", (element) =>
    getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean).length,
  );
}

async function display(page: Page, selector: string) {
  return page.$eval(selector, (element) => getComputedStyle(element).display);
}

async function checkDesktop(browser: Browser) {
  const { context, page } = await open(browser, 1500, 1000);
  try {
    assert.equal(
      await display(page, "body > header"),
      "none",
      "排版页应隐藏全局站头，只保留合并后的工作台顶栏",
    );
    const text = await page.evaluate(() => document.body.innerText);
    assert.ok(text.includes("Inkset"), "合并顶栏应包含品牌");
    assert.ok(text.includes("返回画廊"), "合并顶栏应包含返回画廊");
    assert.equal(await columns(page), 5, "1500px 应显示三栏");

    await page.locator("button::-p-text(收起样式)").click();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#typeset-token-panel")!).display === "none",
    );
    assert.equal(await columns(page), 3, "收起样式后应回到两栏");
    await page.locator("button[aria-label='展开样式面板']").click();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#typeset-token-panel")!).display === "flex",
    );
    assert.equal(await columns(page), 5, "重新展开应恢复三栏");
  } finally {
    await close(context, page);
  }
  console.log("PASS 宽屏：站头已合并，三栏可收起/展开");
}

async function checkMedium(browser: Browser) {
  const { context, page } = await open(browser, 1150, 900);
  try {
    assert.equal(await columns(page), 3, "1150px 应为编辑 + 预览两栏");
    const panel = await page.$eval("#typeset-token-panel", (element) => ({
      position: getComputedStyle(element).position,
      visibility: getComputedStyle(element).visibility,
    }));
    assert.deepEqual(panel, { position: "absolute", visibility: "hidden" });

    const editorHeight = await page.$eval(
      "textarea[aria-label='Markdown 正文']",
      (element) => element.getBoundingClientRect().height,
    );
    assert.ok(editorHeight > 300, `编辑框不应被压扁，实际 ${editorHeight}`);

    await page.locator("button[aria-controls='typeset-token-panel']:not([aria-label])").click();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#typeset-token-panel")!).visibility === "visible",
    );
    const drawer = await page.$eval("#typeset-token-panel", (element) => {
      const rect = element.getBoundingClientRect();
      const grid = document.querySelector(".typeset-grid")!.getBoundingClientRect();
      return { top: rect.top, gridTop: grid.top };
    });
    assert.ok(Math.abs(drawer.top - drawer.gridTop) < 1, "抽屉应从内容区顶部开始，不能盖住顶栏");
    assert.ok(
      (await page.evaluate(() => document.body.innerText)).includes("返回画廊"),
      "抽屉打开时顶栏仍应可见",
    );

    await page.locator("button[aria-label='关闭样式抽屉']").click();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#typeset-token-panel")!).visibility === "hidden",
    );
  } finally {
    await close(context, page);
  }
  console.log("PASS 中等宽度：两栏 + 样式抽屉，顶栏不被遮挡");
}

async function checkMobile(browser: Browser) {
  const { context, page } = await open(browser, 390, 844);
  try {
    assert.equal(await display(page, "body > header"), "none");
    assert.equal(await display(page, "nav[aria-label='排版视图']"), "grid");
    const panels = await page.$$eval("[data-typeset-panel]", (nodes) =>
      Object.fromEntries(
        nodes.map((node) => [
          node.getAttribute("data-typeset-panel"),
          getComputedStyle(node).display,
        ]),
      ),
    );
    assert.deepEqual(panels, { editor: "flex", preview: "none", tokens: "none" });

    await page.locator("nav[aria-label='排版视图'] button::-p-text(预览)").click();
    assert.equal(await display(page, "[data-typeset-panel='preview']"), "flex");
    assert.equal(await display(page, "[data-typeset-panel='editor']"), "none");
    await page.locator("nav[aria-label='排版视图'] button::-p-text(样式)").click();
    assert.equal(await display(page, "[data-typeset-panel='tokens']"), "flex");

    const text = await page.evaluate(() => document.body.innerText);
    for (const removed of ["MARKDOWN", "实样预览", "主题细节"]) {
      assert.ok(!text.includes(removed), `小屏不应再出现「${removed}」标题栏`);
    }
  } finally {
    await close(context, page);
  }
  console.log("PASS 小屏：三视图切换，无多余标题栏");
}

async function checkHomeHeader(browser: Browser) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  try {
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(base, { waitUntil: "load" });
    assert.notEqual(await display(page, "body > header"), "none", "首页仍应保留站头");
    const filter = await page.$eval("form[role='search']", (form) => {
      const card = form.parentElement;
      return {
        text: card?.innerText ?? "",
        border: card ? getComputedStyle(card).borderTopWidth : "0px",
      };
    });
    assert.ok(
      filter.text.includes("标签") && filter.text.includes("排序"),
      "搜索、标签和排序应合并到同一张筛选卡",
    );
    assert.notEqual(filter.border, "0px", "筛选卡应有统一边框");
    const firstCardTop = await page.$eval("main article", (element) => {
      const rect = element.getBoundingClientRect();
      return rect.top + window.scrollY;
    });
    assert.ok(
      firstCardTop < 844,
      `手机首屏应能看到第一张主题卡，实际从 ${firstCardTop}px 开始`,
    );
  } finally {
    await close(context, page);
  }
  console.log("PASS 首页站头保留，搜索/标签/排序合并，手机首屏可见主题卡");
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true });
  try {
    await checkDesktop(browser);
    await checkMedium(browser);
    await checkMobile(browser);
    await checkHomeHeader(browser);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
