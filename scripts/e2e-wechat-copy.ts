import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { load } from "cheerio";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { seedThemes } from "../src/lib/themes";
import { replaceMarkdown } from "./e2e/editor";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const slug = "vermilion-seal";
const rules = [
  ["额度用尽且厂商给了重置时间", "暂停到重置为止。"],
  ["限流且带 `Retry-After`", "暂停到该时间。"],
  ["余额不足", "先停 30 分钟，再次出现依次 2 小时、8 小时、1 天、3 天、1 周。"],
  ["ChatGPT 账号额度用尽", "优先用厂商重置时间；没有就用窗口刷新；都没有则停 5 小时。"],
  ["其他失败", "先停 1 分钟，重复出现翻倍，最多 10 分钟（限流最多 30 分钟）。"],
];
const markdown = [
  "## 429 的暂停规则", "", ...rules.map(([title, detail]) => `- **${title}**：${detail}`), "",
  "3. **先做**：检查", "   - 子项", "4. [x] 完成", "", "另一组", "",
  "0. 从零开始", "1. 下一项", "", "段落和换行", "",
  "- **多段**：首段", "", "  第二段。", "", "- 作者手动  ", "  换行。", "",
  "- **示例**：保留代码", "  ```text", "  a  b", "  c", "  ```", "", "> 引用保留左右留白。", "", "结束。",
].join("\n");
const normalize = (s: string) => s.replaceAll("\u00a0", " ").replace(/\r\n/g, "\n");

async function guestVariant(page: Page) {
  return page.evaluate((themeSlug) => {
    const id = new URL(location.href).searchParams.get("local");
    return id
      ? localStorage.getItem(`inkset:typeset-variant:guest:${id}:${themeSlug}`)
      : localStorage.getItem("inkset:typeset-variant");
  }, slug);
}

async function copyAndPaste(page: Page) {
  // 上次复制的成功提示会保留 2200ms；先等回到 idle，再等本次复制完成。
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "复制到公众号"));
  const counts = await page.evaluate(() => ({
    lists: document.querySelectorAll(".theme-preview-content ul, .theme-preview-content ol").length,
    tables: document.querySelectorAll(".theme-preview-content table").length,
  }));
  await page.locator("button::-p-text(复制到公众号)").click();
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some(b => b.textContent.includes("已复制")));
  const status = await page.evaluate(() => [...document.querySelectorAll("button")]
    .find(button => button.textContent?.includes("已复制"))?.textContent ?? "");
  if (counts.lists) {
    assert.ok(status.includes(`${counts.lists} 个列表已转为段落`), `复制摘要应统计 ${counts.lists} 个列表，实际 ${status}`);
  } else {
    assert.ok(!status.includes("列表"), `无列表时摘要不应提列表，实际 ${status}`);
  }
  if (counts.tables) {
    assert.ok(status.includes(`${counts.tables} 个表格已应用内联样式`), `复制摘要应统计 ${counts.tables} 个表格，实际 ${status}`);
  } else {
    assert.ok(!status.includes("表格"), `无表格时摘要不应提表格，实际 ${status}`);
  }

  // 真正按下粘贴快捷键，从浏览器交给接收方的事件中读取两种 MIME。
  await page.evaluate(() => {
    document.getElementById("paste-target")?.remove();
    const target = document.createElement("div");
    target.id = "paste-target";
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
  const target = await page.waitForSelector("#paste-target[data-html][data-plain]");
  assert.ok(target);
  const { html, plain } = await target.evaluate(el => ({ html: el.getAttribute("data-html"), plain: el.getAttribute("data-plain") }));
  assert.ok(html && plain);
  return { target, html, plain, counts, status };
}

async function checkPagePadding(page: Page, vertical: string, horizontal: string) {
  const preview = await page.$eval(".theme-preview-content > section", root => {
    const style = getComputedStyle(root);
    const inline = (root as HTMLElement).style;
    return {
      inlinePadding: [inline.paddingTop, inline.paddingRight, inline.paddingBottom, inline.paddingLeft],
      horizontalPadding: [style.paddingLeft, style.paddingRight],
      verticalPadding: [style.paddingTop, style.paddingBottom],
      background: style.backgroundColor,
      nestedPadding: [...root.querySelectorAll("blockquote, pre")].map(node => {
        const block = node.tagName === "PRE" ? node.parentElement : node;
        if (!block) throw new Error("缺少代码块容器");
        const inset = getComputedStyle(block);
        return [inset.paddingTop, inset.paddingRight, inset.paddingBottom, inset.paddingLeft];
      }),
      width: root.getBoundingClientRect().width,
      hostWidth: root.parentElement?.getBoundingClientRect().width,
    };
  });
  assert.deepEqual(preview.inlinePadding, [vertical, horizontal, vertical, horizontal], "预览 HTML 应保留原始 tokens 边距");
  assert.deepEqual(preview.horizontalPadding, ["20px", "20px"], "网页预览应保留左右留白");
  assert.deepEqual(preview.verticalPadding, [vertical, vertical], "预览不应改变上下边距");
  assert.equal(preview.width, preview.hostWidth, "文章背景应铺满预览纸张，不产生外层白边");

  const copied = await copyAndPaste(page);
  const geometry = await copied.target.evaluate((el, fragment) => {
    const receiver = el as HTMLDivElement;
    receiver.style.cssText = "position:fixed;left:0;top:0;width:393px;box-sizing:border-box;padding:0 20px;background:white";
    receiver.innerHTML = fragment;
    const root = receiver.firstElementChild;
    const paragraph = root?.querySelector(":scope > p");
    if (!root || !paragraph) throw new Error("缺少剪贴板根节点或正文段落");
    const style = getComputedStyle(root);
    return {
      horizontalPadding: [style.paddingLeft, style.paddingRight],
      horizontalMargin: [style.marginLeft, style.marginRight],
      verticalPadding: [style.paddingTop, style.paddingBottom],
      paragraphWidth: paragraph.getBoundingClientRect().width,
      background: style.backgroundColor,
      nestedPadding: [...root.querySelectorAll("blockquote, pre")].map(node => {
        const block = node.tagName === "PRE" ? node.parentElement : node;
        if (!block) throw new Error("缺少代码块容器");
        const inset = getComputedStyle(block);
        return [inset.paddingTop, inset.paddingRight, inset.paddingBottom, inset.paddingLeft];
      }),
    };
  }, copied.html);
  assert.deepEqual(geometry.horizontalPadding, ["0px", "0px"], "仅剪贴板清除文章根节点左右 padding");
  assert.deepEqual(geometry.horizontalMargin, ["0px", "0px"], "剪贴板文章不应额外缩窄公众号正文");
  assert.deepEqual(geometry.verticalPadding, ["0px", vertical], "复制应清除顶部边距并保留底部边距");
  assert.equal(geometry.paragraphWidth, 353, "393px 接收区扣除宿主左右各 20px 后，正文应占满 353px");
  assert.equal(geometry.background, preview.background, "复制应保留文章背景");
  assert.deepEqual(geometry.nestedPadding, preview.nestedPadding, "复制不应改变内层代码块、引用的边距");
  return { ...copied, background: geometry.background };
}

async function checkCopy(browser: Browser, fallback: boolean) {
  const context = await browser.createBrowserContext();
  try {
    await context.overridePermissions(new URL(base).origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
    const page = await context.newPage();
    await page.evaluateOnNewDocument((text, slug, fallback) => {
      localStorage.setItem(`inkset:draft:${slug}`, text);
      if (fallback) Object.defineProperty(window, "ClipboardItem", { value: undefined });
    }, markdown, slug, fallback);
    await page.goto(`${base}/typeset/${slug}`, { waitUntil: "load" });
    await page.waitForFunction(() => [...document.querySelectorAll("ul > li")].some(li => li.textContent.includes("额度用尽且厂商给了重置时间")));
    const { target, html, plain } = await checkPagePadding(page, "32px", "0px");
    const $ = load(html);
    assert.equal($("ul, ol, li").length, 0, "微信剪贴板中的要点应使用带文字标记的段落");
    const rows = $("p").map((_, row) => normalize($(row).text()).trim()).get();
    const expected = rules.map(([label, detail]) => `• ${label.replaceAll("`", "")}：${detail}`);
    const plainLines = normalize(plain).split("\n").map(line => line.trim());
    for (const [i, text] of expected.entries()) {
      const row = $("p").filter((_, el) => normalize($(el).text()).trim() === text);
      assert.equal(row.length, 1, `第 ${i + 1} 条标题和说明应同属一个段落`);
      assert.equal(row.find("br, p, section, div").length, 0);
      assert.equal(row.find("strong").text(), rules[i][0].replaceAll("`", ""));
      assert.equal(plainLines.filter(line => line === text).length, 1);
      if (i === 1) assert.equal(row.find("strong span[style]").text(), "Retry-After");
    }
    for (const row of ["3. 先做：检查", "• 子项", "4. ☑ 完成", "0. 从零开始", "1. 下一项", "• 多段：首段", "第二段。", "• 示例：保留代码"]) {
      assert.ok(rows.includes(row), `缺少正确的段落 ${row}`);
      assert.ok(plainLines.includes(row), `纯文本缺少 ${row}`);
    }
    assert.ok(rows.indexOf("3. 先做：检查") < rows.indexOf("• 子项") && rows.indexOf("• 子项") < rows.indexOf("4. ☑ 完成"));
    assert.equal($("p").filter((_, el) => $(el).text().includes("作者手动")).find("br").length, 1);
    assert.ok(normalize(plain).includes("• 作者手动\n换行。"));
    assert.equal($("pre code").text().trimEnd(), "a  b\nc");
    assert.ok(normalize(plain).includes("a  b\nc"));
    assert.deepEqual(plainLines.filter(line => line.startsWith("• ")).slice(0, 5), expected);

    // 接收区较宽时五个冒号紧接标题；窄屏的长说明仍可按栏宽自然折行。
    const geometry = await target.evaluate((el, fragment) => {
      const receiver = el as HTMLDivElement;
      receiver.style.cssText = "position:fixed;left:0;top:0;width:760px;background:white";
      receiver.innerHTML = fragment;
      const paragraphs = [...receiver.querySelectorAll("p")];
      const lines = paragraphs.filter(p => p.textContent.trimStart().startsWith("•")).slice(0, 5);
      const [parentLeft, childLeft] = ["3. 先做：检查", "• 子项"].map(text => {
        const p = paragraphs.find(p => p.textContent.replace(/\s+/g, " ").trim() === text);
        if (!p) throw new Error(`找不到段落 ${text}`);
        const content = document.createRange();
        content.selectNodeContents(p);
        return content.getBoundingClientRect().left;
      });
      const nestedIndent = childLeft - parentLeft;
      const sameLine = lines.map(p => {
        const texts = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        for (let node = texts.nextNode(); node; node = texts.nextNode()) {
          const offset = node.textContent?.indexOf("：") ?? -1;
          if (offset < 0) continue;
          const title = p.querySelector("strong");
          if (!title) return false;
          const colon = document.createRange();
          colon.setStart(node, offset);
          colon.setEnd(node, offset + 1);
          return Math.abs(title.getBoundingClientRect().top - colon.getBoundingClientRect().top) < 8;
        }
        return false;
      });
      receiver.style.width = "225px";
      const longRow = lines[2];
      return { sameLine, nestedIndent, wraps: longRow.offsetHeight > parseFloat(getComputedStyle(longRow).lineHeight) * 1.5 };
    }, html);
    assert.ok(geometry.nestedIndent > 0, "子列表段落需要比父列表多一级缩进");
    assert.deepEqual(geometry.sameLine, Array(5).fill(true));
    assert.equal(geometry.wraps, true);
    console.log(`PASS ${fallback ? "兼容复制" : "ClipboardItem"} 的真实粘贴事件：五条规则、有序编号、子列表、任务、自然段、显式换行和代码块`);
  } finally {
    await context.close();
  }
}

/** 缓存边距原样保留；网页预览与公众号剪贴板各自使用接收方的左右留白。 */
async function checkPreviewAndClipboardPadding(browser: Browser, fallback: boolean) {
  const theme = seedThemes.find(t => t.slug === slug);
  assert.ok(theme, `缺少种子主题 ${slug}`);
  const cached = {
    slug,
    tokens: {
      ...theme.tokens,
      page: { ...theme.tokens.page, padding: "34px 22px", background: "#123456" },
    },
  };
  const context = await browser.createBrowserContext();
  try {
    await context.overridePermissions(new URL(base).origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
    const page = await context.newPage();
    await page.evaluateOnNewDocument((text, slug, cache, fallback) => {
      localStorage.setItem(`inkset:draft:${slug}`, text);
      localStorage.setItem("inkset:typeset-variant", cache);
      if (fallback) Object.defineProperty(window, "ClipboardItem", { value: undefined });
    }, markdown, slug, JSON.stringify(cached), fallback);
    await page.goto(`${base}/typeset/${slug}`, { waitUntil: "load" });
    await page.waitForFunction(() => [...document.querySelectorAll("ul > li")].some(li => li.textContent.includes("额度用尽且厂商给了重置时间")));
    // 无列表场景沿用 34px 22px 缓存，确保它也经过剪贴板边距处理。
    for (const scenario of ["cached", "no-list", "reset"]) {
      if (scenario === "cached") {
        await page.waitForFunction(() => document.querySelector<HTMLInputElement>('input[aria-label="页面背景颜色"]')?.value === "#123456");
      } else if (scenario === "reset") {
        // 800px 下样式面板是独立视图，先切到「样式」再点恢复。
        await page.locator("nav[aria-label='排版视图'] button::-p-text(样式)").click();
        await page.locator("button::-p-text(恢复原样)").click();
        await page.waitForFunction(() =>
          localStorage.getItem("inkset:typeset-variant") === null &&
          !Object.keys(localStorage).some((key) => key.startsWith("inkset:typeset-variant:guest:")) &&
          [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "恢复原样" && b.disabled),
        );
      } else {
        await replaceMarkdown(page, "## 普通文章\n\n没有列表的正文。");
        await page.waitForFunction(() => document.querySelector(".theme-preview-content > section > p")?.textContent === "没有列表的正文。");
      }
      const { target, html, background } = await checkPagePadding(page, scenario === "reset" ? "32px" : "34px", scenario === "reset" ? "0px" : "22px");
      if (scenario !== "reset") {
        const saved = JSON.parse((await guestVariant(page)) ?? "null");
        assert.deepEqual(saved, cached, "预览和复制都不应重写缓存中的 tokens");
        assert.equal(background, "rgb(18, 52, 86)", "缓存的背景微调应保留");
      } else {
        assert.equal(background, "rgb(255, 254, 251)", "恢复原样应使用主题背景");
      }
      if (scenario === "no-list") {
        assert.equal(load(html)("ul, ol, li").length, 0);
        assert.ok(html.includes("没有列表的正文。"), "无列表文章也应输出处理后的剪贴板 HTML");
      }
      await target.evaluate(el => el.remove());
    }
    console.log(`PASS ${fallback ? "兼容复制" : "ClipboardItem"}：预览左右 20px、上下保留；缓存 tokens 原样保留；缓存、reset 和无列表文章的复制左右与顶部均为 0，393px 接收区正文宽 353px`);
  } finally {
    await context.close();
  }
}

async function checkLocalImages(browser: Browser) {
  const context = await browser.createBrowserContext();
  try {
    await context.overridePermissions(new URL(base).origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
    const page = await context.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto(`${base}/typeset/${slug}`, { waitUntil: "load" });
    await replaceMarkdown(page, "本机配图测试");
    const input = await page.waitForSelector("input[type=file][multiple]");
    assert.ok(input);
    await input.uploadFile("docs/editor.png");
    const waitForImages = (count: number) => page.waitForFunction(expected => {
      const images = document.querySelectorAll<HTMLImageElement>(".theme-preview-content img");
      return images.length === expected && [...images].every(image => image.naturalWidth > 0);
    }, {}, count);
    await waitForImages(1);

    const editor = "textarea[aria-label='Markdown 正文']";
    await page.$eval(editor, (textarea, png) => {
      const input = textarea as HTMLTextAreaElement;
      input.setSelectionRange(input.value.length, input.value.length);
      const clipboardData = new DataTransfer();
      const bytes = Uint8Array.from(atob(png), char => char.charCodeAt(0));
      clipboardData.items.add(new File([bytes], "截图.png", { type: "image/png" }));
      input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
      // 保存图片期间用户改变了选区，完成时只能替换发起粘贴时的选区。
      input.select();
    }, readFileSync("docs/account.png").toString("base64"));
    await waitForImages(2);
    await page.reload();
    await waitForImages(2);
    const source = await page.$eval(editor, el => (el as HTMLTextAreaElement).value);
    assert.equal(new Set(source.match(/inkset-image:[a-f\d-]{36}/g)).size, 2, "草稿应保存两张图片的独立引用");
    assert.ok(source.includes("本机配图测试") && !/data:image|blob:/.test(source));

    await page.locator("button[aria-label='插入图片']").click();
    await page.locator("button[aria-label='复制图片 editor.png']").click();
    await page.waitForFunction(() => document.querySelector("dialog[open]")?.textContent?.includes("已复制"));
    assert.ok(await page.evaluate(async () => {
      const items = await navigator.clipboard.read();
      return items.some((item) => item.types.includes("image/png"));
    }), "单独复制应提供可粘贴的 PNG 图片");
    await page.keyboard.press("Escape");

    for (const fallback of [false, true]) {
      if (fallback) {
        await page.evaluate(() => {
          Object.defineProperty(window, "ClipboardItem", { value: undefined });
        });
      }
      const { html, plain } = await copyAndPaste(page);
      const sources = load(html)("img").map((_, image) => image.attribs.src).get();
      assert.equal(new Set(sources).size, 2, "粘贴后应保留两张不同的图片");
      assert.ok(sources.every(src => src.startsWith("data:image/png;base64,")), "富文本应嵌入 PNG 数据");
      assert.ok(!/inkset-image:|blob:|data-inkset-image/.test(html) && plain.includes("editor"), "复制后保留图片说明并移除本机引用");
    }
    await replaceMarkdown(page, "正文\n\n![图注](inkset-image:01234567-0011-4000-aabb-123456789abc)");
    await page.waitForFunction(() => document.body.innerText.includes("本机缺少 1 张图片"));
    await page.locator("button[aria-label^='检查排版']").click();
    await page.locator("[data-publish-issue='image']").click();
    await page.waitForFunction(() => document.activeElement?.tagName === "TEXTAREA");
    const selected = await page.$eval(editor, el => {
      const input = el as HTMLTextAreaElement;
      return input.value.slice(input.selectionStart, input.selectionEnd);
    });
    assert.ok(selected.startsWith("![图注]"), "应定位到缺图的原段");
    const missing = await copyAndPaste(page);
    assert.ok(missing.html.includes("【缺图 · 图注】") && !missing.html.includes("inkset-image:"));
    console.log("PASS 本机选图和截图粘贴、选区保护、刷新恢复、单图复制、两种剪贴板路径内嵌图片、缺图定位");
  } finally {
    await context.close();
  }
}

async function main() {
  const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium",
    "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find(p => p && existsSync(p));
  assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");
  const browser = await puppeteer.launch({ executablePath, headless: true });
  try {
    await checkCopy(browser, false);
    await checkCopy(browser, true);
    await checkPreviewAndClipboardPadding(browser, false);
    await checkPreviewAndClipboardPadding(browser, true);
    await checkLocalImages(browser);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
