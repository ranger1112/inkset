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

    console.log("PASS 换主题保留正文、每主题独立微调、非法颜色保留预览");
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
