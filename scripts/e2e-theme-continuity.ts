import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const marker = "# 主题切换连续性测试\n\n换一张皮肤，这篇文章不能丢。";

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
    await page.evaluateOnNewDocument(() => {
      try {
        if (!sessionStorage.getItem("e2e-theme-continuity-fixture")) {
          localStorage.clear();
          sessionStorage.setItem("e2e-theme-continuity-fixture", "1");
        }
      } catch {
        // about:blank 等无源文档忽略
      }
    });
    await page.setViewport({ width: 1500, height: 1000 });
    await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await page.waitForFunction(
      () => document.querySelector("textarea[aria-label='Markdown 正文']") !== null,
    );

    await page.locator("textarea[aria-label='Markdown 正文']").fill(marker);
    await page.waitForFunction(
      (text) => localStorage.getItem("inkset:draft")?.includes(text),
      {},
      "主题切换连续性测试",
    );
    await page.locator("input[aria-label='页面背景色值']").fill("#abcdef");
    await page.waitForFunction(() =>
      localStorage
        .getItem("inkset:typeset-variant:vermilion-seal")
        ?.includes("#abcdef"),
    );

    await page.select('select[aria-label="切换主题"]', "paper-minimal");
    await page.waitForFunction(() => location.pathname === "/typeset/paper-minimal");
    await page.waitForFunction(
      (text) =>
        document
          .querySelector<HTMLTextAreaElement>("textarea[aria-label='Markdown 正文']")
          ?.value.includes(text),
      {},
      "主题切换连续性测试",
    );

    await page.select('select[aria-label="切换主题"]', "vermilion-seal");
    await page.waitForFunction(() => location.pathname === "/typeset/vermilion-seal");
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='页面背景色值']") as HTMLInputElement)
          ?.value === "#abcdef",
    );
    assert.ok(
      await page.evaluate(() =>
        (document.querySelector("textarea[aria-label='Markdown 正文']") as HTMLTextAreaElement)
          .value.includes("主题切换连续性测试"),
      ),
      "换回原主题后正文仍需保留",
    );
    assert.ok(
      await page.evaluate(() =>
        localStorage.getItem("inkset:draft")?.includes("主题切换连续性测试"),
      ),
      "未登录草稿应跨主题共用同一份",
    );

    // 非法颜色不能清空预览
    await page.locator("input[aria-label='文字颜色色值']").fill("#12");
    await page.waitForFunction(() =>
      document.body.innerText.includes("颜色格式不合法"),
    );
    assert.ok(
      await page.evaluate(
        () => (document.querySelector(".theme-preview-content")?.innerHTML.length ?? 0) > 0,
      ),
      "非法颜色应保留上一次有效预览",
    );
    await page.locator("input[aria-label='文字颜色色值']").fill("#333333");
    await page.waitForFunction(
      () => !document.body.innerText.includes("颜色格式不合法"),
    );
    await page.locator("textarea[aria-label='Markdown 正文']").click();
    await page.waitForFunction(
      () => localStorage.getItem("inkset:recent-colors")?.includes("#333333"),
    );
    assert.ok(
      (await page.$$eval("button[aria-label^='使用最近颜色']", (nodes) => nodes.length)) > 0,
      "选择颜色后应出现最近使用色块",
    );
    const diagram = await page.$eval(
      "[aria-label='间距示意']",
      (element) => element.textContent ?? "",
    );
    assert.ok(
      diagram.includes("上 ") && diagram.includes("下 "),
      "区域间距应有可视化示意",
    );
    assert.ok(
      await page.$("[aria-label='预览纸面宽度 390px']"),
      "预览区应显示纸面宽度",
    );

    // 分组重置：只回退正文组，标题组保持
    await page.locator("input[aria-label='一级标题字号']").fill("40");
    await page.keyboard.press("Tab");
    await page.locator("input[aria-label='行高']").fill("2.4");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='行高']") as HTMLInputElement)
          ?.value === "2.4",
    );
    await page.locator("button[aria-label='重置正文']").click();
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='行高']") as HTMLInputElement)
          ?.value !== "2.4",
    );
    assert.equal(
      await page.$eval(
        "input[aria-label='页面背景色值']",
        (element) => (element as HTMLInputElement).value,
      ),
      "#fffefb",
      "正文分组重置应恢复背景色",
    );
    assert.equal(
      await page.$eval(
        "input[aria-label='一级标题字号']",
        (element) => (element as HTMLInputElement).value,
      ),
      "40",
      "正文分组重置不应影响标题组",
    );

    // F05：粘贴带首尾空格的颜色，字段、最近颜色、预览和刷新后必须一致
    const colorInput = "input[aria-label='文字颜色色值']";
    await page.locator(colorInput).fill(" #223344 ");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      (selector) =>
        (document.querySelector(selector) as HTMLInputElement)?.value === "#223344",
      {},
      colorInput,
    );
    await page.waitForFunction(() =>
      localStorage.getItem("inkset:recent-colors")?.includes("#223344"),
    );
    assert.ok(
      !(await page.evaluate(() => localStorage.getItem("inkset:recent-colors") ?? "")).includes(
        " #223344",
      ),
      "最近颜色不应保留首尾空格",
    );
    assert.equal(
      await page.$eval(
        ".theme-preview-content section p",
        (element) => getComputedStyle(element).color,
      ),
      "rgb(34, 51, 68)",
      "带空格的颜色应应用到预览",
    );
    await page.locator(colorInput).fill("oops");
    await page.waitForFunction(() => document.body.innerText.includes("颜色格式不合法"));
    assert.equal(
      await page.$eval(
        ".theme-preview-content section p",
        (element) => getComputedStyle(element).color,
      ),
      "rgb(34, 51, 68)",
      "非法输入应保留上一次有效颜色",
    );
    await page.locator(colorInput).fill("#445566");
    await page.keyboard.press("Tab");
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(
      (selector) =>
        (document.querySelector(selector) as HTMLInputElement)?.value === "#445566",
      {},
      colorInput,
    );
    assert.equal(
      await page.$eval(
        ".theme-preview-content section p",
        (element) => getComputedStyle(element).color,
      ),
      "rgb(68, 85, 102)",
      "刷新后颜色应与预览一致",
    );

    // F01：A 主题 21px → B 主题 19px → 后退 / 前进 / 刷新，地址与工作台必须同步
    const fontInput = "input[aria-label='字号']";
    await page.locator(fontInput).fill("21");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      (selector) => (document.querySelector(selector) as HTMLInputElement)?.value === "21",
      {},
      fontInput,
    );
    await page.select('select[aria-label="切换主题"]', "paper-minimal");
    await page.waitForFunction(() => location.pathname === "/typeset/paper-minimal");
    await page.locator(fontInput).fill("19");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      (selector) => (document.querySelector(selector) as HTMLInputElement)?.value === "19",
      {},
      fontInput,
    );

    await page.goBack();
    await page.waitForFunction(() => location.pathname === "/typeset/vermilion-seal");
    await page.waitForFunction(
      () =>
        (document.querySelector("select[aria-label='切换主题']") as HTMLSelectElement)?.value ===
        "vermilion-seal",
    );
    await page.waitForFunction(
      (selector) => (document.querySelector(selector) as HTMLInputElement)?.value === "21",
      {},
      fontInput,
    );
    assert.ok(
      await page.evaluate(() => Boolean((history.state as { __NA?: boolean } | null)?.__NA)),
      "后退条目的 history.state 应保留 Next 路由树",
    );

    await page.goForward();
    await page.waitForFunction(() => location.pathname === "/typeset/paper-minimal");
    await page.waitForFunction(
      (selector) => (document.querySelector(selector) as HTMLInputElement)?.value === "19",
      {},
      fontInput,
    );
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(
      (selector) => (document.querySelector(selector) as HTMLInputElement)?.value === "19",
      {},
      fontInput,
    );

    console.log("PASS 换主题保留正文、后退/前进主题同步、颜色 trim、分组重置与最近颜色");
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
