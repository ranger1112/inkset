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
  try {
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
  }

  await checkMobileScrollAndCopy(browser);
  await checkFollowPreview(browser);
  } finally {
    await browser.close();
  }
}

/** v0.3：编辑光标跟随预览；手动滚动暂停，恢复后回到当前段落。 */
async function checkFollowPreview(browser: import("puppeteer-core").Browser) {
  const context = await browser.createBrowserContext();
  try {
    await context.overridePermissions(new URL(base).origin, [
      "clipboard-read",
      "clipboard-write",
      "clipboard-sanitized-write",
    ]);
    const page = await context.newPage();
    await page.setViewport({ width: 1500, height: 1000 });
    const markdown = Array.from(
      { length: 90 },
      (_, index) =>
        `## 第 ${index + 1} 段\n\n这是用于测试跟随滚动的第 ${index + 1} 段正文，内容足够长，方便确认段落位置。`,
    ).join("\n\n");
    await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await page.waitForFunction(
      () => document.querySelector("textarea[aria-label='Markdown 正文']") !== null,
    );
    await page.$eval(
      "textarea[aria-label='Markdown 正文']",
      (element, text) => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          "value",
        )?.set;
        setter?.call(element, text);
        element.dispatchEvent(new Event("input", { bubbles: true }));
      },
      markdown,
    );
    await page.waitForFunction(() =>
      Object.entries(localStorage).some(
        ([key, value]) =>
          key.startsWith("inkset:guest:draft:") && value?.includes("第 90 段"),
      ),
    );

    await page.locator("button[aria-label='预览跟随']").click();
    await page.waitForFunction(
      () =>
        document.querySelector("button[aria-label='预览跟随']")?.getAttribute("aria-pressed") ===
        "true",
    );
    const placeCaret = async (marker: string) => {
      await page.$eval(
        "textarea[aria-label='Markdown 正文']",
        (element, text) => {
          const textarea = element as HTMLTextAreaElement;
          const index = textarea.value.indexOf(text);
          textarea.focus();
          textarea.setSelectionRange(index, index);
        },
        marker,
      );
      // 真实按键触发 React 的 select / keyup，而不是只派发合成事件。
      await page.keyboard.press("ArrowRight");
    };
    const inPreview = (marker: string) =>
      page.evaluate((text) => {
        const container = document.querySelector<HTMLElement>(
          "[data-typeset-panel='preview'] .overflow-y-auto",
        );
        const node = [...document.querySelectorAll<HTMLElement>(
          ".theme-preview-content section > *",
        )].find((item) => item.textContent?.includes(text));
        if (!container || !node) return false;
        const host = container.getBoundingClientRect();
        const rect = node.getBoundingClientRect();
        return rect.top >= host.top && rect.top < host.bottom;
      }, marker);

    await placeCaret("第 60 段");
    await page.waitForFunction(
      (marker) => {
        const container = document.querySelector<HTMLElement>(
          "[data-typeset-panel='preview'] .overflow-y-auto",
        );
        const node = [...document.querySelectorAll<HTMLElement>(
          ".theme-preview-content section > *",
        )].find((item) => item.textContent?.includes(marker));
        if (!container || !node) return false;
        const host = container.getBoundingClientRect();
        const rect = node.getBoundingClientRect();
        return rect.top >= host.top && rect.top < host.bottom;
      },
      { timeout: 5000 },
      "第 60 段",
    );

    // 手动滚动预览后暂停跟随
    await new Promise((resolve) => setTimeout(resolve, 200));
    await page.$eval(
      "[data-typeset-panel='preview'] .overflow-y-auto",
      (element) => {
        (element as HTMLElement).scrollTop = 0;
      },
    );
    await page.waitForFunction(
      () => document.querySelector("button[aria-label='回到编辑位置']") !== null,
    );
    await placeCaret("第 80 段");
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(
      await page.$eval(
        "[data-typeset-panel='preview'] .overflow-y-auto",
        (element) => (element as HTMLElement).scrollTop,
      ),
      0,
      "暂停跟随后编辑光标不应拉回预览",
    );

    await page.locator("button[aria-label='回到编辑位置']").click();
    await page.waitForFunction(() => {
      const container = document.querySelector<HTMLElement>(
        "[data-typeset-panel='preview'] .overflow-y-auto",
      );
      const node = [...document.querySelectorAll<HTMLElement>(
        ".theme-preview-content section > *",
      )].find((item) => item.textContent?.includes("第 80 段"));
      if (!container || !node) return false;
      const host = container.getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      return rect.top >= host.top && rect.top < host.bottom;
    });
    assert.ok(await inPreview("第 80 段"), "恢复跟随后应定位原段落");

    // 点选二级标题后修改字号，应影响全文二级标题而不动正文
    await page.locator("button[aria-label='点选样式']").click();
    await page.$eval(".theme-preview-content h2", (element) =>
      (element as HTMLElement).click(),
    );
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "二级标题字号",
    );
    await page.locator("input[aria-label='二级标题字号']").fill("30");
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => {
      const headings = [
        ...document.querySelectorAll<HTMLElement>(".theme-preview-content h2"),
      ];
      return (
        headings.length > 1 &&
        headings.every((heading) => getComputedStyle(heading).fontSize === "30px")
      );
    });
    assert.notEqual(
      await page.$eval(
        ".theme-preview-content p",
        (element) => getComputedStyle(element).fontSize,
      ),
      "30px",
      "改标题字号不应影响正文",
    );

    // 点选轮廓只存在于工作台，复制出的 HTML 不能带这些标记
    await page.locator("button::-p-text(复制到公众号)").click();
    await page.waitForFunction(() => document.body.innerText.includes("已复制"));
    await page.evaluate(() => {
      const target = document.createElement("div");
      target.id = "pick-paste";
      target.contentEditable = "true";
      target.addEventListener(
        "paste",
        (event) => {
          target.dataset.html = event.clipboardData?.getData("text/html") ?? "";
          event.preventDefault();
        },
        { once: true },
      );
      document.body.append(target);
      target.focus();
    });
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.down(modifier);
    await page.keyboard.press("v");
    await page.keyboard.up(modifier);
    const pasteTarget = await page.waitForSelector("#pick-paste[data-html]");
    assert.ok(pasteTarget, "粘贴目标应收到剪贴板 HTML");
    const copiedHtml = await pasteTarget.evaluate(
      (node) => (node as HTMLElement).dataset.html ?? "",
    );
    for (const marker of ["data-picked", "data-pick-hover", "outline"]) {
      assert.ok(
        !copiedHtml.includes(marker),
        `复制 HTML 不应包含点选标记 ${marker}`,
      );
    }
    await page.keyboard.press("Escape");
    console.log("PASS 编辑光标跟随预览，手动滚动暂停，恢复后回到原段落；点选标题影响全文");
  } finally {
    await context.close();
  }
}

/** F04：长文在预览/样式间往返要保住位置，文末复制不需要滚回顶部。 */
async function checkMobileScrollAndCopy(browser: import("puppeteer-core").Browser) {
  const context = await browser.createBrowserContext();
  try {
    await context.overridePermissions(new URL(base).origin, [
      "clipboard-read",
      "clipboard-write",
      "clipboard-sanitized-write",
    ]);
    const page = await context.newPage();
    await page.setViewport({ width: 390, height: 844 });
    const markdown = Array.from(
      { length: 90 },
      (_, index) =>
        `## 第 ${index + 1} 段\n\n这是用于测试长文滚动位置的第 ${index + 1} 段正文，内容足够长，确保切换视图后段落位置仍然可以定位。`,
    ).join("\n\n");
    await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await page.waitForFunction(
      () => document.querySelector("textarea[aria-label='Markdown 正文']") !== null,
    );
    // 长文本用原生 setter + input 事件，确保 React 的受控 textarea 收到变更。
    await page.$eval(
      "textarea[aria-label='Markdown 正文']",
      (element, text) => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          "value",
        )?.set;
        setter?.call(element, text);
        element.dispatchEvent(new Event("input", { bubbles: true }));
      },
      markdown,
    );
    await page.waitForFunction(() =>
      Object.entries(localStorage).some(
        ([key, value]) =>
          key.startsWith("inkset:guest:draft:") && value?.includes("第 90 段"),
      ),
    );

    await page.locator("nav[aria-label='排版视图'] button::-p-text(预览)").click();
    await page.waitForFunction(
      () =>
        document.querySelector(".theme-preview-content section") !== null &&
        document.documentElement.scrollHeight > 2000,
    );
    // 视图切换的滚动恢复在 rAF 里执行；等它完成后再设置测试位置。
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    await page.evaluate(() => window.scrollTo(0, 1200));
    const before = await page.evaluate(() => ({
      y: window.scrollY,
      anchor:
        [...document.querySelectorAll<HTMLElement>(".theme-preview-content section > *")]
          .find((element) => element.getBoundingClientRect().bottom > 0)
          ?.textContent?.slice(0, 24) ?? "",
    }));
    assert.ok(before.y > 1000, `长文应能滚到 1200px，实际 ${before.y}`);

    const readView = () =>
      page.evaluate(() => ({
        y: window.scrollY,
        anchor:
          [...document.querySelectorAll<HTMLElement>(".theme-preview-content section > *")]
            .find((element) => element.getBoundingClientRect().bottom > 0)
            ?.textContent?.slice(0, 24) ?? "",
      }));

    // 不排版、只切视图：滚动位置应基本原样回来
    await page.locator("nav[aria-label='排版视图'] button::-p-text(样式)").click();
    await page.locator("nav[aria-label='排版视图'] button::-p-text(预览)").click();
    await page.waitForFunction(() => window.scrollY > 1000, { timeout: 5000 });
    const same = await readView();
    assert.ok(
      Math.abs(same.y - before.y) < 120,
      `往返预览后应回到原位置，实际 ${before.y} → ${same.y}`,
    );
    assert.equal(same.anchor, before.anchor, "普通视图切换应回到原段落");

    // 调整字号后重排：允许像素位置变化，但必须还停在原段落
    await page.locator("nav[aria-label='排版视图'] button::-p-text(样式)").click();
    await page.locator("input[aria-label='字号']").fill("20");
    await page.keyboard.press("Tab");
    await page.locator("nav[aria-label='排版视图'] button::-p-text(预览)").click();
    await page.waitForFunction(() => window.scrollY > 600, { timeout: 5000 });
    const reflowed = await readView();
    assert.equal(reflowed.anchor, before.anchor, "调整字号后应回到原段落");

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const copy = "[data-preview-copy] button";
    const box = await page.$eval(copy, (element) => {
      const rect = element.getBoundingClientRect();
      return { y: rect.y, height: rect.height };
    });
    assert.ok(
      box.y > 0 && box.y < 844 && box.height > 0,
      `长文末尾复制按钮应在视口内，实际 ${JSON.stringify(box)}`,
    );
    await page.locator(copy).click();
    await page.waitForFunction(
      (selector) => document.querySelector(selector)?.textContent?.includes("已复制"),
      {},
      copy,
    );
    console.log("PASS 长文预览往返保持段落位置，文末复制可达");
  } finally {
    await context.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
