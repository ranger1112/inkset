import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";
import { replaceMarkdown } from "./e2e/editor";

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

type Page = import("puppeteer-core").Page;

async function guestDraft(page: Page) {
  return page.evaluate(() => {
    const id = new URL(location.href).searchParams.get("local");
    return id ? localStorage.getItem(`inkset:guest:draft:${id}`) : null;
  });
}

async function switchTheme(page: Page, slug: string) {
  await page.locator("button[data-theme-picker]").click();
  const option = `[role="option"][data-theme-slug="${slug}"]`;
  await page.waitForSelector(option);
  await page.locator(option).click();
  await page.waitForFunction(
    () => document.querySelector("[role='listbox']") === null,
  );
}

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
    await replaceMarkdown(page, marker);
    await page.waitForFunction(
      (text) =>
        Object.entries(localStorage).some(
          ([key, value]) =>
            key.startsWith("inkset:guest:draft:") && value?.includes(text),
        ),
      {},
      "主题切换连续性测试",
    );
    await page.waitForFunction(() => document.body.innerText.includes("草稿已保存在本机"));
    await page.locator("input[aria-label='页面背景色值']").fill("#abcdef");
    await page.waitForFunction(() =>
      Object.entries(localStorage).some(
        ([key, value]) =>
          key.startsWith("inkset:typeset-variant:guest:") &&
          key.endsWith(":vermilion-seal") &&
          value?.includes("#abcdef"),
      ),
    );

    // 标题旁的主题选择器支持搜索；Esc 关闭后焦点回到标题，不落到 body。
    await page.locator("button[data-theme-picker]").click();
    await page.waitForSelector("[role='listbox']");
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () => document.activeElement?.hasAttribute("data-theme-picker"),
    );
    // 输入“纸”后只剩一条，Enter 直接切换。
    await page.locator("button[data-theme-picker]").click();
    await page.locator("input[aria-label='搜索并切换主题']").fill("纸");
    await page.waitForFunction(() => {
      const options = [...document.querySelectorAll("[role='option']")];
      return (
        options.length === 1 && options[0].textContent?.includes("纸感极简")
      );
    });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => location.pathname === "/typeset/paper-minimal");
    await page.waitForFunction(
      (text) =>
        document
          .querySelector<HTMLTextAreaElement>("textarea[aria-label='Markdown 正文']")
          ?.value.includes(text),
      {},
      "主题切换连续性测试",
    );

    await switchTheme(page, "vermilion-seal");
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
      (await guestDraft(page))?.includes("主题切换连续性测试"),
      "未登录换主题应保留同一份文档正文",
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
    const paperLabel = await page.$eval(
      "[aria-label^='预览纸面宽度']",
      (element) => ({
        text: element.textContent?.trim() ?? "",
        label: element.getAttribute("aria-label") ?? "",
      }),
    );
    assert.equal(
      paperLabel.label,
      `预览纸面宽度 ${paperLabel.text}`,
      "预览宽度标注应与读屏名称一致",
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

    // 仅看已修改：只列差异项，单项恢复后可撤销
    await page.locator("button[data-style-mode='modified']").click();
    await page.waitForFunction(
      () => document.querySelector("[data-reset-field='headings.h1.fontSize']") !== null,
    );
    assert.equal(
      await page.$$eval("[data-reset-field]", (nodes) => nodes.length),
      1,
      "分组重置后应只剩一级标题字号一项差异",
    );
    const diffRow = await page.$eval(
      "[data-reset-field='headings.h1.fontSize']",
      (element) => element.parentElement?.textContent ?? "",
    );
    assert.ok(
      diffRow.includes("一级标题字号") && diffRow.includes("40"),
      `差异行应显示原值与当前值，实际 ${diffRow}`,
    );
    await page.locator("[data-reset-field='headings.h1.fontSize']").click();
    await page.waitForFunction(() => document.body.innerText.includes("当前使用主题原样"));
    assert.equal(
      await page.$$eval("[data-reset-field]", (nodes) => nodes.length),
      0,
      "单项恢复后差异列表应为空",
    );
    await page.locator("button[aria-label='撤销样式修改']").click();
    await page.waitForFunction(
      () => document.querySelector("[data-reset-field='headings.h1.fontSize']") !== null,
    );
    await page.locator("button[data-style-mode='all']").click();
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='一级标题字号']") as HTMLInputElement)?.value ===
        "40",
    );

    // 数值输入：方向键按单位步进，Shift 加速
    const sizeInput = "input[aria-label='字号']";
    await page.focus(sizeInput);
    const sizeBefore = Number(
      await page.$eval(sizeInput, (element) => (element as HTMLInputElement).value),
    );
    await page.keyboard.press("ArrowUp");
    await page.waitForFunction(
      (selector, value) =>
        Number((document.querySelector(selector) as HTMLInputElement)?.value) === value + 1,
      {},
      sizeInput,
      sizeBefore,
    );
    await page.keyboard.down("Shift");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.up("Shift");
    await page.waitForFunction(
      (selector, value) =>
        Number((document.querySelector(selector) as HTMLInputElement)?.value) === value + 10,
      {},
      sizeInput,
      sizeBefore + 1,
    );
    // 清空草稿再按 Esc：未提交的空值不应写入历史，输入框恢复当前值
    await page.$eval(sizeInput, (element) => (element as HTMLInputElement).select());
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      (selector, value) =>
        Number((document.querySelector(selector) as HTMLInputElement)?.value) === value,
      {},
      sizeInput,
      sizeBefore + 11,
    );

    // 连续拖动滑块只产生一个撤销点
    const slider = "input[aria-label='正文行高滑块']";
    assert.ok(await page.$(slider), "无单位正文行高应显示滑块");
    await new Promise((resolve) => setTimeout(resolve, 700));
    const sliderBase = Number(
      await page.$eval(slider, (element) => (element as HTMLInputElement).value),
    );
    await page.$eval(
      slider,
      (element, values) => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set;
        for (const value of values) {
          setter?.call(element, String(value));
          element.dispatchEvent(new Event("input", { bubbles: true }));
        }
      },
      [1.3, 1.6, 1.9],
    );
    await page.waitForFunction(
      (selector) =>
        Math.abs(Number((document.querySelector(selector) as HTMLInputElement)?.value) - 1.9) <
        0.001,
      {},
      slider,
    );
    await page.locator("button[aria-label='撤销样式修改']").click();
    await page.waitForFunction(
      (selector, value) =>
        Math.abs(Number((document.querySelector(selector) as HTMLInputElement)?.value) - value) <
        0.001,
      {},
      slider,
      sliderBase,
    );

    // 三项差异计数、单项恢复、撤销，以及换主题后按各自基准重算
    await page.locator("input[aria-label='页面背景色值']").fill("#abcdef");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='页面背景色值']") as HTMLInputElement)?.value ===
        "#abcdef",
    );
    const modifiedCount = () =>
      page.$eval(
        "button[data-style-mode='modified']",
        (node) => node.textContent?.match(/\d+/)?.[0] ?? "",
      );
    await page.locator("button[data-style-mode='modified']").click();
    await page.waitForFunction(
      () => document.querySelectorAll("[data-reset-field]").length === 3,
    );
    assert.equal(await modifiedCount(), "3", "三项差异应计数为 3");
    await page.locator("[data-reset-field='page.background']").click();
    await page.waitForFunction(
      () => document.querySelectorAll("[data-reset-field]").length === 2,
    );
    assert.equal(await modifiedCount(), "2", "单项恢复后应剩 2 项");
    await page.locator("button[aria-label='撤销样式修改']").click();
    await page.waitForFunction(
      () => document.querySelectorAll("[data-reset-field]").length === 3,
    );
    assert.equal(await modifiedCount(), "3", "撤销后应回到 3 项");

    await switchTheme(page, "paper-minimal");
    await page.waitForFunction(() => location.pathname === "/typeset/paper-minimal");
    await page.waitForFunction(
      () =>
        document
          .querySelector("[data-theme-picker]")
          ?.getAttribute("data-theme-current") === "paper-minimal",
    );
    await page.locator("button[data-style-mode='modified']").click();
    await page.waitForFunction(() => document.body.innerText.includes("当前使用主题原样"));
    assert.equal(
      await page.$$eval("[data-reset-field]", (nodes) => nodes.length),
      0,
      "换到未微调的主题后差异应清零",
    );
    await switchTheme(page, "vermilion-seal");
    await page.waitForFunction(() => location.pathname === "/typeset/vermilion-seal");
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='一级标题字号']") as HTMLInputElement)?.value ===
        "40",
    );
    await page.locator("button[data-style-mode='modified']").click();
    await page.waitForFunction(
      () => document.querySelectorAll("[data-reset-field]").length === 3,
    );
    await page.locator("button[data-style-mode='all']").click();

    // 常驻对比：触屏 / 键盘也能持续看主题原样
    const previewBackground = () =>
      page.$eval(
        ".theme-preview-content > section",
        (element) => getComputedStyle(element).backgroundColor,
      );
    assert.equal(await previewBackground(), "rgb(171, 205, 239)");
    await page.locator("button[aria-label='对比原样']").click();
    await page.waitForFunction(() => document.body.innerText.includes("查看原样"));
    assert.equal(
      await previewBackground(),
      "rgb(255, 254, 251)",
      "对比中应使用主题原始背景",
    );
    await page.locator("button[aria-label='对比原样']").click();
    await page.waitForFunction(() => !document.body.innerText.includes("查看原样"));
    assert.equal(
      await previewBackground(),
      "rgb(171, 205, 239)",
      "退出对比应回到当前微调",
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
    await switchTheme(page, "paper-minimal");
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
        document
          .querySelector("[data-theme-picker]")
          ?.getAttribute("data-theme-current") === "vermilion-seal",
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

    // 本机存储失败时不能继续显示「已保存在本机」
    const blocked = await browser.createBrowserContext();
    try {
      const blockedPage = await blocked.newPage();
      await blockedPage.setViewport({ width: 1500, height: 1000 });
      await blockedPage.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
      await blockedPage.waitForFunction(
        () => document.querySelector("textarea[aria-label='Markdown 正文']") !== null,
      );
      // 页面完成 hydration 后再让 localStorage 写入失败，只影响本次编辑。
      await blockedPage.evaluate(`
        Object.defineProperty(window.localStorage, "setItem", {
          configurable: true,
          value() {
            throw new DOMException("QuotaExceededError", "QuotaExceededError");
          }
        });
      `);
      await replaceMarkdown(blockedPage, "# 本机写入失败测试\n\n正文仍然可以编辑。");
      await blockedPage.waitForFunction(() =>
        document.body.innerText.includes("本机保存失败"),
      );
      console.log("PASS 本机存储失败时显示对应状态");
    } finally {
      await blocked.close().catch(() => undefined);
    }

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
