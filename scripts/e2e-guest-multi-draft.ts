import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer, { type BrowserContext, type Page } from "puppeteer-core";
import { replaceMarkdown } from "./e2e/editor";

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

async function waitReady(page: Page) {
  await page.waitForFunction(
    (selector) => document.querySelector<HTMLTextAreaElement>(selector) !== null,
    {},
    editor,
  );
  await page.waitForFunction(
    () => new URL(location.href).searchParams.get("local") !== null,
  );
}

async function localId(page: Page) {
  return page.evaluate(() => new URL(location.href).searchParams.get("local"));
}

async function editorValue(page: Page) {
  return page.$eval(editor, (element) => (element as HTMLTextAreaElement).value);
}

async function expectEditor(page: Page, text: string) {
  await page.waitForFunction(
    ({ selector, expected }) =>
      (document.querySelector(selector) as HTMLTextAreaElement | null)?.value === expected,
    {},
    { selector: editor, expected: text },
  );
}

async function openArticleMenu(page: Page) {
  await page.locator("button[aria-label^='文章菜单']").click();
}

async function clickMenuItem(page: Page, text: string) {
  await page.locator(`button[role='menuitem']::-p-text(${text})`).click();
}

async function cleanOpen(context: BrowserContext) {
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  await page.goto(`${base}/`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
  await waitReady(page);
  return page;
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
    const page = await cleanOpen(context);
    const idA = await localId(page);
    assert.ok(idA, "未登录工作台应生成 local 文档 id");

    await replaceMarkdown(page, "# A 文章\n\n这是 A 的第一段");
    await page.waitForFunction(
      (id) =>
        localStorage.getItem(`inkset:guest:draft:${id}`)?.includes("这是 A 的第一段"),
      {},
      idA,
    );
    await page.waitForFunction(
      (id) => localStorage.getItem("inkset:guest:draft-index")?.includes(id),
      {},
      idA,
    );

    // A 先做一点样式微调，沿用排版时才有东西可继承。
    await page.locator("input[aria-label='字号']").fill("19");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='字号']") as HTMLInputElement)?.value ===
        "19",
    );

    // 沿用排版新建：B 空白、继承 A 的当前风格，但正文和撤销不跟过去。
    await openArticleMenu(page);
    assert.ok(
      await page.evaluate(() =>
        document.querySelector("[role='menu']")?.textContent?.includes("A 文章"),
      ),
      "文章菜单应显示当前标题",
    );
    await clickMenuItem(page, "沿用此排版写新稿");
    await page.waitForFunction(
      (old) => new URL(location.href).searchParams.get("local") !== old,
      {},
      idA,
    );
    await expectEditor(page, "");
    const idB = await localId(page);
    assert.ok(idB && idB !== idA, "沿用排版应生成新的文档 id");
    await page.waitForFunction(
      (id) =>
        localStorage.getItem(`inkset:typeset-variant:guest:${id}:vermilion-seal`) !== null,
      {},
      idB,
    );
    const clonedVariant = await page.evaluate(
      (id) =>
        localStorage.getItem(`inkset:typeset-variant:guest:${id}:vermilion-seal`),
      idB,
    );
    assert.ok(clonedVariant?.includes('"slug":"vermilion-seal"'), "B 应继承当前主题风格");
    assert.equal(
      await page.$eval(
        "input[aria-label='字号']",
        (element) => (element as HTMLInputElement).value,
      ),
      "19",
      "B 应继承 A 的字号",
    );

    // 改 B 的字号，不能改动 A 的微调。
    await page.locator("input[aria-label='字号']").fill("21");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='字号']") as HTMLInputElement)?.value ===
        "21",
    );
    const aVariantAfterB = await page.evaluate(
      (id) =>
        localStorage.getItem(`inkset:typeset-variant:guest:${id}:vermilion-seal`),
      idA,
    );
    assert.equal(
      JSON.parse(aVariantAfterB ?? "{}").tokens?.page?.fontSize,
      "19px",
      "B 的字号修改不应写进 A 的风格缓存",
    );

    // 最近草稿回到 A：正文和原风格都要回来。
    await openArticleMenu(page);
    await clickMenuItem(page, "A 文章");
    await page.waitForFunction(
      (id) => new URL(location.href).searchParams.get("local") === id,
      {},
      idA,
    );
    await expectEditor(page, "# A 文章\n\n这是 A 的第一段");
    assert.equal(
      await page.$eval(
        "input[aria-label='字号']",
        (element) => (element as HTMLInputElement).value,
      ),
      "19",
      "回到 A 后应保持自己的字号，不带 B 的 21",
    );

    // 换主题保留当前文档和 local id。
    await page.locator("button[data-theme-picker]").click();
    await page.locator("[role='option'][data-theme-slug='paper-minimal']").click();
    await page.waitForFunction(() => location.pathname === "/typeset/paper-minimal");
    await page.waitForFunction(
      (id) => new URL(location.href).searchParams.get("local") === id,
      {},
      idA,
    );
    await expectEditor(page, "# A 文章\n\n这是 A 的第一段");

    // 两个标签页交替输入，刷新后各自恢复。
    const pageB = await context.newPage();
    await pageB.setViewport({ width: 1200, height: 900 });
    await pageB.goto(`${base}/typeset/vermilion-seal?local=${idB}`, {
      waitUntil: "load",
    });
    await waitReady(pageB);
    await pageB.bringToFront();
    await replaceMarkdown(pageB, "# B 文章\n\n这是 B 的第一段");
    await page.bringToFront();
    await replaceMarkdown(page, "# A 文章\n\n这是 A 的第二段");
    await pageB.reload({ waitUntil: "load" });
    await waitReady(pageB);
    await page.reload({ waitUntil: "load" });
    await waitReady(page);
    await expectEditor(page, "# A 文章\n\n这是 A 的第二段");
    await expectEditor(pageB, "# B 文章\n\n这是 B 的第一段");
    const previewB = await pageB.evaluate(
      () => document.querySelector(".theme-preview-content")?.textContent ?? "",
    );
    assert.ok(previewB.includes("B 文章") && previewB.includes("这是 B 的第一段"));
    assert.ok(!previewB.includes("这是 A 的第二段"), "B 的预览不能被 A 的正文污染");

    // 复制 B 的富文本和纯文本，都不能混入 A 的段落。
    await pageB.bringToFront();
    await pageB.locator("button::-p-text(复制到公众号)").click();
    await pageB.waitForFunction(() => document.body.innerText.includes("已复制"));
    const clipboardB = await pageB.evaluate(async () => {
      const items = await navigator.clipboard.read();
      const html = items.find((item) => item.types.includes("text/html"));
      const text = items.find((item) => item.types.includes("text/plain"));
      return {
        html: html ? await (await html.getType("text/html")).text() : "",
        text: text ? await (await text.getType("text/plain")).text() : "",
      };
    });
    assert.ok(
      clipboardB.html.includes("这是 B 的第一段") && clipboardB.text.includes("这是 B 的第一段"),
      "复制结果应包含 B 的正文",
    );
    assert.ok(
      !clipboardB.html.includes("这是 A 的第二段") &&
        !clipboardB.text.includes("这是 A 的第二段"),
      "复制 B 的 HTML / 纯文本不能混入 A",
    );

    // 首页只在有本机草稿时显示「继续上次排版」，指向最近编辑的 A。
    const home = await context.newPage();
    await home.setViewport({ width: 1200, height: 900 });
    await home.goto(`${base}/`, { waitUntil: "load" });
    await home.waitForFunction(() =>
      [...document.querySelectorAll("a")].some((link) =>
        link.textContent?.includes("继续上次排版"),
      ),
    );
    const continueHref = await home.evaluate(
      () =>
        [...document.querySelectorAll("a")]
          .find((link) => link.textContent?.includes("继续上次排版"))
          ?.getAttribute("href") ?? "",
    );
    assert.equal(
      continueHref,
      `/typeset/paper-minimal?local=${idA}`,
      "首页应继续最近编辑的 A，并带上文档 id",
    );

    // 不带 local 打开另一主题，应当是新空白文章，而不是 A/B 的正文。
    const pageC = await context.newPage();
    await pageC.setViewport({ width: 1200, height: 900 });
    await pageC.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await waitReady(pageC);
    const idC = await localId(pageC);
    assert.ok(idC && idC !== idA && idC !== idB, "无 local 进入应生成新文档");
    assert.equal(await editorValue(pageC), "", "新文档不应继承最近一篇的正文");

    // 旧版单稿升级：接管 inkset:draft，迁到独立 id 后删除旧键。
    const legacyContext = await browser.createBrowserContext();
    const legacy = await legacyContext.newPage();
    await legacy.setViewport({ width: 1200, height: 900 });
    await legacy.goto(`${base}/`, { waitUntil: "load" });
    await legacy.evaluate(() => {
      localStorage.clear();
      localStorage.setItem("inkset:draft", "# 旧稿\n\n旧版留下的正文");
    });
    await legacy.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await waitReady(legacy);
    await legacy.waitForFunction(
      (selector) =>
        (document.querySelector(selector) as HTMLTextAreaElement | null)?.value.includes(
          "旧版留下的正文",
        ),
      {},
      editor,
    );
    const legacyId = await localId(legacy);
    assert.ok(legacyId, "旧稿迁移后应获得 local id");
    assert.equal(
      await legacy.evaluate(() => localStorage.getItem("inkset:draft")),
      null,
      "迁移成功后应删除旧全局键",
    );
    assert.ok(
      await legacy.evaluate(
        (id) => localStorage.getItem(`inkset:guest:draft:${id}`)?.includes("旧版留下的正文"),
        legacyId,
      ),
      "旧稿正文应落到独立文档键",
    );
    await legacyContext.close();

    console.log(
      "PASS 匿名多稿：沿用排版新建、样式隔离、最近草稿、换主题保留、双标签恢复、复制隔离、无 local 新稿与旧稿迁移",
    );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
