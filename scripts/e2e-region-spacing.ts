import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer, { type Browser, type Page } from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const slug = "vermilion-seal";
const markdown = [
  "# 一级标题", "", "## 二级标题", "", "### 三级标题", "", "#### 四级标题", "",
  "##### 五级标题", "", "###### 六级标题", "", "正文段落中的 `inline code` 保持自然排列。", "",
  "```text", "  a  b", "c", "```", "", "> 引用正文", "", "- 列表项目", "  - 子列表", "",
  "| 列名 |", "| --- |", "| 内容 |", "", "---", "", "![测试图片](/icon.svg)",
].join("\n");
const cases = [
  ...[1, 2, 3, 4, 5, 6].map(level => ({ id: `h${level}`, label: `H${level} 标题`, selector: `h${level}` })),
  { id: "codeBlock", label: "代码块", selector: ":scope > section:has(> pre)" },
  { id: "blockquote", label: "引用", selector: ":scope > blockquote" },
  { id: "list", label: "列表", selector: ":scope > ul" },
  { id: "listItem", label: "列表项", selector: ":scope > ul > li" },
  { id: "table", label: "表格", selector: ":scope > section:has(> table)" },
  { id: "hr", label: "分隔线", selector: ":scope > hr" },
  { id: "image", label: "图片", selector: 'img[alt="测试图片"]' },
];

async function value(page: Page, label: string) {
  return page.$eval(`input[aria-label="${label}"]`, input => (input as HTMLInputElement).value);
}

async function guestVariant(page: Page) {
  return page.evaluate((themeSlug) => {
    const id = new URL(location.href).searchParams.get("local");
    return id
      ? localStorage.getItem(`inkset:typeset-variant:guest:${id}:${themeSlug}`)
      : localStorage.getItem("inkset:typeset-variant");
  }, slug);
}

async function enter(page: Page, label: string, next: string) {
  await page.locator(`input[aria-label="${label}"]`).fill(next);
  await page.keyboard.press("Tab");
  await page.waitForFunction((label, next) => {
    return document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)?.value === next;
  }, {}, label, next);
}

async function copy(page: Page) {
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "复制到公众号"));
  await page.locator("button::-p-text(复制到公众号)").click();
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some(b => b.textContent.includes("已复制")));
  const copiedLabel = await page.evaluate(() =>
    [...document.querySelectorAll("button")].find(button => button.textContent?.includes("已复制"))?.textContent ?? "",
  );
  assert.match(
    copiedLabel,
    /列表已转为段落|表格已应用内联样式/,
    "复制反馈应说明公众号不支持而转换的内容",
  );
  await page.evaluate(() => {
    document.getElementById("region-paste")?.remove();
    const target = document.createElement("div");
    target.id = "region-paste";
    target.contentEditable = "true";
    target.addEventListener("paste", event => {
      target.dataset.html = event.clipboardData?.getData("text/html");
      target.dataset.plain = event.clipboardData?.getData("text/plain");
      event.preventDefault();
    }, { once: true });
    document.body.append(target);
    target.focus();
  });
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.down(modifier);
  await page.keyboard.press("v");
  await page.keyboard.up(modifier);
  const target = await page.waitForSelector("#region-paste[data-html][data-plain]");
  assert.ok(target);
  return target.evaluate(el => ({ html: el.getAttribute("data-html") ?? "", plain: el.getAttribute("data-plain") ?? "" }));
}

async function checkSpacing(browser: Browser, fallback: boolean) {
  const context = await browser.createBrowserContext();
  try {
    await context.overridePermissions(new URL(base).origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
    const page = await context.newPage();
    await page.setViewport({ width: 1500, height: 1000 });
    await page.evaluateOnNewDocument((text, slug, fallback) => {
      // 只初始化一次，让刷新验证真实的草稿和风格缓存，而不是重新注入测试值。
      if (!sessionStorage.getItem("region-spacing-fixture")) {
        localStorage.clear();
        localStorage.setItem(`inkset:draft:${slug}`, text);
        sessionStorage.setItem("region-spacing-fixture", "1");
      }
      if (fallback) Object.defineProperty(window, "ClipboardItem", { value: undefined });
    }, markdown, slug, fallback);
    await page.goto(`${base}/typeset/${slug}`, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector(".theme-preview-content h6")?.textContent === "六级标题");
    await page.waitForSelector('select[aria-label="间距区域"]');
    const ids = await page.$$eval('select[aria-label="间距区域"] option', options => options.map(option => (option as HTMLOptionElement).value));
    assert.deepEqual(new Set(ids), new Set(["paragraph", ...cases.map(item => item.id), "page"]));
    assert.equal(await guestVariant(page), null, "打开间距面板不应把主题写成微调");

    // 单独修改每类块的上下值：一边改变后，另一边读数不应串改。
    for (const item of cases) {
      await page.select('select[aria-label="间距区域"]', item.id);
      const oldBottom = await value(page, `${item.label}下间距`);
      await enter(page, `${item.label}上间距`, "6");
      assert.equal(await value(page, `${item.label}下间距`), oldBottom);
      await enter(page, `${item.label}下间距`, "11");
      const result = await page.$eval(".theme-preview-content > section", (root, selector) => {
        const block = root.querySelector(selector);
        if (!block) throw new Error(`找不到 ${selector}`);
        const style = getComputedStyle(block);
        return [style.marginTop, style.marginBottom];
      }, item.selector);
      assert.deepEqual(result, ["6px", "11px"], `${item.label}应独立控制上/下外间距`);
    }

    // 正文控制值就是实际半值 padding，保持旧 margin 的兼容存储。
    await page.select('select[aria-label="间距区域"]', "paragraph");
    await enter(page, "正文段前留白", "4");
    await enter(page, "正文段后留白", "7");
    const paragraph = await page.$eval(".theme-preview-content > section > p", element => {
      const style = getComputedStyle(element);
      return [style.paddingTop, style.paddingBottom];
    });
    assert.deepEqual(paragraph, ["4px", "7px"]);
    const saved = JSON.parse((await guestVariant(page)) ?? "null");
    assert.equal(saved.tokens.paragraph.margin, "8px 0 14px");
    assert.equal(saved.tokens.image.margin, "6px auto 11px", "图片居中的左右 auto 不应被修改");

    // 页面调的是上下内留白；网页20px的视觉侧边与原始token横向值保持分离。
    await page.select('select[aria-label="间距区域"]', "page");
    await enter(page, "页面顶部内留白", "3");
    await enter(page, "页面底部内留白", "9");
    const outer = await page.$eval(".theme-preview-content > section", element => {
      const style = getComputedStyle(element);
      return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
    });
    assert.deepEqual(outer, ["3px", "20px", "9px", "20px"]);

    // 页面和段落使用 padding，不能提交负值或从控件新增 auto。
    for (const [region, label] of [["page", "页面顶部内留白"], ["paragraph", "正文段前留白"]]) {
      await page.select('select[aria-label="间距区域"]', region);
      const previous = await value(page, label);
      const stored = await guestVariant(page);
      const units = await page.$$eval(`select[aria-label="${label}单位"] option`, options => options.map(option => (option as HTMLOptionElement).value));
      assert.equal(units.includes("auto"), false, "内留白不能提供 auto 选项");
      await page.locator(`input[aria-label="${label}"]`).fill("-4");
      await page.keyboard.press("Tab");
      assert.equal(await value(page, label), previous, "无效负内留白失焦后应恢复原值");
      assert.equal(await guestVariant(page), stored, "负内留白不应写入 tokens");
    }

    // 小数单位、0、区域切换及清空重输。
    await page.select('select[aria-label="间距区域"]', "h2");
    await page.select('select[aria-label="H2 标题上间距单位"]', "em");
    const decimalInput = await page.$('input[aria-label="H2 标题上间距"]');
    assert.ok(decimalInput);
    await decimalInput.click();
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.down(modifier);
    await page.keyboard.press("a");
    await page.keyboard.up(modifier);
    await page.keyboard.press("Backspace");
    for (const character of "1.25") {
      await page.keyboard.type(character);
      assert.equal(await decimalInput.evaluate(input => document.activeElement === input), true, "逐字输入小数不能丢失焦点");
    }
    assert.equal(await value(page, "H2 标题上间距"), "1.25");
    await page.keyboard.press("Tab");
    await enter(page, "H2 标题下间距", "0");
    await page.locator('input[aria-label="H2 标题上间距"]').fill("");
    await page.select('select[aria-label="间距区域"]', "codeBlock");
    assert.equal(await value(page, "代码块上间距"), "6");
    await page.select('select[aria-label="间距区域"]', "h2");
    assert.equal(await value(page, "H2 标题上间距"), "1.25");
    assert.equal(await value(page, "H2 标题下间距"), "0");
    const beforeReload = await guestVariant(page);
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>('input[aria-label="H2 标题上间距"]')?.value === "1.25");
    assert.equal(await guestVariant(page), beforeReload);
    assert.equal(await page.$eval('select[aria-label="H2 标题上间距单位"]', el => (el as HTMLSelectElement).value), "em");

    const copied = await copy(page);
    const receipt = await page.evaluate(({ html }) => {
      const target = document.getElementById("region-paste")!;
      target.style.cssText = "position:fixed;left:0;top:0;width:393px;padding:0 20px;box-sizing:border-box";
      target.innerHTML = html;
      const root = target.firstElementChild!;
      const style = getComputedStyle(root);
      const heading = getComputedStyle(root.querySelector("h2")!);
      const code = getComputedStyle(root.querySelector("section:has(> pre)")!);
      const paragraph = getComputedStyle(root.querySelector(":scope > p")!);
      return {
        root: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
        heading: [heading.marginTop, heading.marginBottom, heading.fontSize],
        code: [code.marginTop, code.marginBottom, code.paddingLeft],
        paragraph: [paragraph.paddingTop, paragraph.paddingBottom],
        codeText: root.querySelector("pre code")?.textContent,
      };
    }, copied);
    // 复制到公众号后顶部内留白清零，底部内留白保留。
    assert.deepEqual(receipt.root, ["0px", "0px", "9px", "0px"]);
    assert.deepEqual(receipt.heading, ["26.25px", "0px", "21px"]);
    assert.deepEqual(receipt.code.slice(0, 2), ["6px", "11px"]);
    assert.notEqual(receipt.code[2], "0px", "代码块内部 padding 应保留");
    assert.deepEqual(receipt.paragraph, ["4px", "7px"]);
    assert.equal(receipt.codeText?.trimEnd(), "  a  b\nc");
    await page.evaluate(() => document.getElementById("region-paste")?.remove());

    // 清空中的输入在恢复原样时也必须回到当前主题，不遗留空白草稿。
    await page.locator('input[aria-label="H2 标题上间距"]').fill("");
    await page.locator("button::-p-text(恢复原样)").click();
    await page.waitForFunction(() =>
      document.querySelector<HTMLInputElement>('input[aria-label="H2 标题上间距"]')?.value === "40" &&
      !Object.keys(localStorage).some((key) => key.startsWith("inkset:typeset-variant:guest:")),
    );
    assert.equal(await value(page, "H2 标题下间距"), "16");
    await page.select('select[aria-label="间距区域"]', "codeBlock");
    assert.equal(await value(page, "代码块上间距"), "20");
    assert.equal(await value(page, "代码块下间距"), "20");

    // 普通十进制不能被 Number 字符串化成协议不接受的指数形式。
    await page.select('select[aria-label="间距区域"]', "h2");
    for (const decimal of ["0.0000001", "1000000000000000000000"]) {
      await enter(page, "H2 标题上间距", decimal);
      const margin = (JSON.parse((await guestVariant(page)) ?? "null").tokens.headings.h2.margin as string);
      assert.equal(margin.split(/\s+/)[0], `${decimal}px`);
    }

    // 协议里已有的 vh/vw/%/auto 不能被误显示为 16px，刷新也不能丢失。
    await page.select('select[aria-label="H2 标题上间距单位"]', "vh");
    await enter(page, "H2 标题上间距", "2");
    await page.select('select[aria-label="H2 标题下间距单位"]', "%");
    await enter(page, "H2 标题下间距", "3");
    await page.select('select[aria-label="间距区域"]', "image");
    await page.select('select[aria-label="图片上间距单位"]', "auto");
    await page.select('select[aria-label="图片下间距单位"]', "vw");
    await enter(page, "图片下间距", "4");
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector<HTMLSelectElement>('select[aria-label="H2 标题上间距单位"]')?.value === "vh");
    assert.equal(await value(page, "H2 标题上间距"), "2");
    assert.equal(await page.$eval('select[aria-label="H2 标题下间距单位"]', input => (input as HTMLSelectElement).value), "%");
    await page.select('select[aria-label="间距区域"]', "image");
    assert.equal(await page.$eval('select[aria-label="图片上间距单位"]', input => (input as HTMLSelectElement).value), "auto");
    assert.equal(await page.$eval('input[aria-label="图片上间距"]', input => (input as HTMLInputElement).disabled), true);
    assert.equal(await value(page, "图片下间距"), "4");
    assert.equal(await page.$eval('select[aria-label="图片下间距单位"]', input => (input as HTMLSelectElement).value), "vw");
    await page.select('select[aria-label="图片上间距单位"]', "px");
    assert.equal(await value(page, "图片上间距"), "0", "从 auto 切换应从 0 开始而非伪造 16px");
    await page.locator("button::-p-text(恢复原样)").click();
    await page.waitForFunction(() =>
      !Object.keys(localStorage).some((key) => key.startsWith("inkset:typeset-variant:guest:")),
    );
    await page.locator("button[data-theme-picker]").click();
    await page.waitForSelector("[role='option'][data-theme-slug='paper-minimal']");
    await page.locator("[role='option'][data-theme-slug='paper-minimal']").click();
    await page.waitForFunction(() => location.pathname === "/typeset/paper-minimal");
    await page.waitForSelector('select[aria-label="间距区域"]');
    assert.equal(await value(page, "H2 标题上间距"), "40");
    console.log(`PASS ${fallback ? "兼容复制" : "ClipboardItem"}：所有区域上下独立、段落兼容、单位/0/清空、缓存刷新、恢复原样、主题切换及真实复制`);
  } finally { await context.close(); }
}

async function main() {
  const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium",
    "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find(candidate => candidate && existsSync(candidate));
  assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");
  const browser = await puppeteer.launch({ executablePath, headless: true });
  try {
    await checkSpacing(browser, false);
    await checkSpacing(browser, true);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
