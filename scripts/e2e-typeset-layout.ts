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
  const { context, page } = await open(browser, 1440, 1000);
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

    await page.locator("button[aria-label='收起样式面板']").click();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#typeset-token-panel")!).display === "none",
    );
    assert.equal(await columns(page), 3, "收起样式后应回到两栏");
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "展开样式面板",
    );
    await page.locator("button[aria-label='展开样式面板']").click();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#typeset-token-panel")!).display === "flex",
    );
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "收起样式面板",
    );
    assert.equal(await columns(page), 5, "重新展开应恢复三栏");

    // 分隔线键盘调宽：方向键改变宽度，读屏能拿到当前值和范围
    const separator = '[role="separator"][aria-label="调整预览栏宽度"]';
    await page.focus(separator);
    const before = await page.$eval(separator, (element) =>
      Number(element.getAttribute("aria-valuenow")),
    );
    assert.ok(Number.isFinite(before) && before > 0, "分隔线应暴露当前宽度");
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(
      (selector, value) =>
        Number(document.querySelector(selector)?.getAttribute("aria-valuenow")) > value,
      {},
      separator,
      before,
    );
    const widened = await page.$eval(separator, (element) =>
      Number(element.getAttribute("aria-valuenow")),
    );
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(
      (selector, value) =>
        Number(document.querySelector(selector)?.getAttribute("aria-valuenow")) < value,
      {},
      separator,
      widened,
    );

    // 点选样式：点中二级标题，只展开标题组并聚焦对应字段
    await page.locator("button[aria-label='点选样式']").click();
    const heading = await page.$(".theme-preview-content h2");
    assert.ok(heading, "预览中应有二级标题");
    await heading.click();
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "二级标题字号",
    );
    assert.ok(
      await page.$eval(
        "details[data-style-group='headings']",
        (element) => (element as HTMLDetailsElement).open,
      ),
      "点选二级标题应展开标题组",
    );
    assert.ok(await page.$("[data-picked]"), "点中的元素应有选中轮廓标记");
    assert.ok(
      (await page.evaluate(() => document.body.innerText)).includes("已选中二级标题"),
      "预览应提示修改的影响范围",
    );
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-picked]"));
    assert.ok(
      await page.evaluate(() =>
        document.activeElement?.getAttribute("aria-label") === "点选样式",
      ),
      "退出点选后焦点应回到模式开关",
    );

    // 固定排版宽度：按选定宽度换行，标注与显示宽度一致
    await page.select("select[aria-label='预览宽度']", "430");
    await page.waitForFunction(() => {
      const paper = document.querySelector<HTMLElement>("[data-preview-paper]");
      const label = document.querySelector("[aria-label^='预览纸面宽度']");
      return paper?.offsetWidth === 430 && label?.textContent?.startsWith("430px");
    });
    await page.select("select[aria-label='预览宽度']", "360");
    await page.waitForFunction(() => {
      const paper = document.querySelector<HTMLElement>("[data-preview-paper]");
      const label = document.querySelector("[aria-label^='预览纸面宽度']");
      return paper?.offsetWidth === 360 && label?.textContent?.startsWith("360px");
    });
    await page.select("select[aria-label='预览宽度']", "auto");
    await page.waitForFunction(() => {
      const paper = document.querySelector<HTMLElement>("[data-preview-paper]");
      const label = document.querySelector("[aria-label^='预览纸面宽度']");
      return (
        paper !== null &&
        label?.textContent?.trim() === `${paper.offsetWidth}px`
      );
    });

    // 调整分栏宽度后，标注跟着纸面实测宽度变化
    await page.focus(separator);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => {
      const paper = document.querySelector<HTMLElement>("[data-preview-paper]");
      const label = document.querySelector("[aria-label^='预览纸面宽度']");
      return (
        paper !== null &&
        paper.offsetWidth < 390 &&
        label?.textContent?.trim() === `${paper.offsetWidth}px`
      );
    });
  } finally {
    await close(context, page);
  }
  console.log("PASS 宽屏：站头已合并，三栏可收起/展开，分隔线可用方向键调宽");
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

async function checkMedium(browser: Browser) {
  for (const width of [1024, 1100, 1200, 1279]) {
    const { context, page } = await open(browser, width, 900);
    try {
      assert.equal(await columns(page), 3, `${width}px 应为编辑 + 预览两栏`);
      const panel = await page.$eval("#typeset-token-panel", (element) => ({
        position: getComputedStyle(element).position,
        display: getComputedStyle(element).display,
      }));
      assert.deepEqual(panel, { position: "absolute", display: "none" });

      const closedOverflow = await horizontalOverflow(page);
      assert.ok(
        closedOverflow <= 1,
        `${width}px 关闭抽屉后不应横向滚动，实际溢出 ${closedOverflow}px`,
      );
      const editorLeft = await page.$eval(
        "textarea[aria-label='Markdown 正文']",
        (element) => element.getBoundingClientRect().left,
      );
      assert.ok(editorLeft >= 0, `${width}px 编辑区不应被推出屏幕，实际 left=${editorLeft}`);

      const editorHeight = await page.$eval(
        "textarea[aria-label='Markdown 正文']",
        (element) => element.getBoundingClientRect().height,
      );
      assert.ok(editorHeight > 300, `编辑框不应被压扁，实际 ${editorHeight}`);

      await page.locator("button[aria-label='打开样式面板']").click();
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector("#typeset-token-panel")!).display === "flex",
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
      const openOverflow = await horizontalOverflow(page);
      assert.ok(
        openOverflow <= 1,
        `${width}px 打开抽屉后也不应横向滚动，实际溢出 ${openOverflow}px`,
      );

      await page.locator("button[aria-label='关闭样式抽屉']").click();
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector("#typeset-token-panel")!).display === "none",
      );
      assert.ok((await horizontalOverflow(page)) <= 1, "关闭抽屉后横向溢出应消失");
      await page.evaluate(() => window.scrollTo(500, 0));
      assert.equal(await page.evaluate(() => window.scrollX), 0, "横向滚动不应移走编辑区");
    } finally {
      await close(context, page);
    }
  }
  console.log("PASS 中等宽度：1024/1100/1200/1279px 抽屉开关均无横向溢出");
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
    await page.waitForFunction(() => {
      const label = document.querySelector("[aria-label^='预览纸面宽度']");
      const paper = document.querySelector<HTMLElement>("[data-preview-paper]");
      if (!label || !paper) return false;
      return label.textContent?.trim() === `${Math.round(paper.getBoundingClientRect().width)}px`;
    });
    const mobilePaper = await page.$eval("[data-preview-paper]", (element) => ({
      width: Math.round(element.getBoundingClientRect().width),
      label: document.querySelector("[aria-label^='预览纸面宽度']")?.textContent?.trim(),
    }));
    assert.ok(mobilePaper.width < 390, `390px 视口纸面应小于 390px，实际 ${mobilePaper.width}`);
    assert.equal(mobilePaper.label, `${mobilePaper.width}px`, "预览宽度标注应取实测值");

    // 手机端主题下拉也不能顶出视口
    await page.locator("button[data-theme-picker]").click();
    const pickerBox = await page.$eval("[role='listbox']", (element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right };
    });
    assert.ok(
      pickerBox.left >= 0 && pickerBox.right <= 390,
      `主题下拉应完整落在 390px 视口内，实际 ${pickerBox.left}–${pickerBox.right}`,
    );
    await page.keyboard.press("Escape");

    // 固定 430px 排版，窄屏只缩放显示比例
    await page.select("select[aria-label='预览宽度']", "430");
    await page.waitForFunction(() => {
      const paper = document.querySelector<HTMLElement>("[data-preview-paper]");
      const label = document.querySelector("[aria-label^='预览纸面宽度']");
      return paper?.offsetWidth === 430 && label?.textContent?.includes("显示");
    });
    const fixedPaper = await page.$eval("[data-preview-paper]", (element) => ({
      layout: (element as HTMLElement).offsetWidth,
      shown: Math.round(element.getBoundingClientRect().width),
    }));
    assert.equal(fixedPaper.layout, 430, "固定模式应按 430px 排版");
    assert.ok(fixedPaper.shown <= 390, `显示宽度应缩进 390px 视口，实际 ${fixedPaper.shown}`);
    await page.select("select[aria-label='预览宽度']", "auto");
    await page.waitForFunction(() => {
      const paper = document.querySelector<HTMLElement>("[data-preview-paper]");
      const label = document.querySelector("[aria-label^='预览纸面宽度']");
      return paper !== null && label?.textContent?.trim() === `${paper.offsetWidth}px`;
    });
    await page.locator("nav[aria-label='排版视图'] button::-p-text(样式)").click();
    assert.equal(await display(page, "[data-typeset-panel='tokens']"), "flex");

    // F03：手机样式视图里撤销/重做必须常驻可见，分组重置也能撤回来
    await page.locator("input[aria-label='字号']").fill("22");
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='字号']") as HTMLInputElement)?.value === "22",
    );
    await page.locator("button[aria-label='重置正文']").click();
    await page.waitForFunction(() => document.body.innerText.includes("已重置正文"));
    const undoBox = await page.$eval("[data-mobile-undo]", (element) => {
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
    assert.ok(undoBox.width > 0 && undoBox.height > 0, "360px 下撤销按钮应可见");
    await page.locator("[data-mobile-undo]").click();
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='字号']") as HTMLInputElement)?.value === "22",
      { timeout: 5000 },
    );
    await page.locator("[data-mobile-redo]").click();
    await page.waitForFunction(
      () =>
        (document.querySelector("input[aria-label='字号']") as HTMLInputElement)?.value !== "22",
    );

    // 手机端「仅看已修改」+ 单项恢复后焦点回到筛选按钮
    await page.locator("[data-mobile-undo]").click();
    await page.locator("button[data-style-mode='modified']").click();
    await page.waitForFunction(() => document.querySelector("[data-reset-field]") !== null);
    const diffField = await page.$eval("[data-reset-field]", (element) =>
      element.getAttribute("data-reset-field"),
    );
    assert.ok(diffField, "手机差异列表应带字段标识");
    await page.locator(`[data-reset-field='${diffField}']`).click();
    await page.waitForFunction(() => document.body.innerText.includes("当前使用主题原样"));
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("data-style-mode") === "modified",
    );
    await page.locator("[data-mobile-undo]").click();
    await page.waitForFunction(() => document.querySelector("[data-reset-field]") !== null);
    await page.locator("button[data-style-mode='all']").click();

    // 手机点选后切到样式，返回预览仍停在原段落
    await page.locator("nav[aria-label='排版视图'] button::-p-text(预览)").click();
    await page.locator("button[aria-label='点选样式']").click();
    await page.evaluate(() => window.scrollTo(0, 600));
    const beforePick = await page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>(".theme-preview-content section > *")]
          .find((element) => element.getBoundingClientRect().bottom > 0)
          ?.textContent?.slice(0, 24) ?? "",
    );
    await page.$eval(".theme-preview-content h2", (element) =>
      (element as HTMLElement).click(),
    );
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#typeset-token-panel")!).display === "flex",
    );
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "二级标题字号",
    );
    await page.locator("nav[aria-label='排版视图'] button::-p-text(预览)").click();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector("[data-typeset-panel='preview']")!).display ===
        "flex",
    );
    await page.waitForFunction(() => window.scrollY > 400);
    assert.equal(
      await page.evaluate(
        () =>
          [...document.querySelectorAll<HTMLElement>(".theme-preview-content section > *")]
            .find((element) => element.getBoundingClientRect().bottom > 0)
            ?.textContent?.slice(0, 24) ?? "",
      ),
      beforePick,
      "手机点选切到样式再返回，应停在原段落",
    );
    await page.keyboard.press("Escape");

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

    // O03：浏览主题是主操作，导入降为次操作，标签栏有溢出提示
    const browse = await page.$eval("a[href='#themes']", (element) => ({
      text: element.textContent?.trim() ?? "",
      background: getComputedStyle(element).backgroundColor,
    }));
    assert.ok(browse.text.includes("浏览主题"), "首屏主操作应为浏览主题");
    assert.notEqual(browse.background, "rgba(0, 0, 0, 0)", "浏览主题应使用实心主按钮");
    assert.equal(
      await page.$eval(
        "a[href='/import']",
        (element) => getComputedStyle(element).backgroundColor,
      ),
      "rgba(0, 0, 0, 0)",
      "导入风格应降为次操作",
    );
    assert.notEqual(
      await page.$eval(
        "[data-tag-fade]",
        (element) => getComputedStyle(element).display,
      ),
      "none",
      "手机标签栏应有边缘渐隐提示",
    );
    await page.locator("a[href='#themes']").click();
    await page.waitForFunction(() => location.hash === "#themes");

    // F07：搜索框有稳定名称，键盘焦点可见
    const label = await page.$eval(
      "label[for='theme-search']",
      (element) => element.textContent?.trim() ?? "",
    );
    assert.ok(label.includes("搜索"), "搜索框应有关联的 label");
    await page.focus("#theme-search");
    const focus = await page.$eval("#theme-search", (element) => {
      const style = getComputedStyle(element);
      return { width: style.outlineWidth, style: style.outlineStyle };
    });
    assert.ok(
      focus.style !== "none" && Number.parseFloat(focus.width) > 0,
      `搜索框聚焦后应有可见描边，实际 ${focus.style} ${focus.width}`,
    );

    const firstCardTop = await page.$eval("main article", (element) => {
      const rect = element.getBoundingClientRect();
      return rect.top + window.scrollY;
    });
    assert.ok(
      firstCardTop < 844,
      `手机首屏应能看到第一张主题卡，实际从 ${firstCardTop}px 开始`,
    );

    // 1440px 浏览器缩放到 200% 时，等效 CSS 视口约 720px，仍不能横向滚动
    await page.setViewport({ width: 720, height: 900 });
    await page.reload({ waitUntil: "load" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
      "200% 缩放下页面不应横向滚动",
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
