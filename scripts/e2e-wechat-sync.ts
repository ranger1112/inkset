import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import puppeteer, { type Page } from "puppeteer-core";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const editor = "textarea[aria-label='Markdown 正文']";
const prisma = new PrismaClient();

function envValue(key: string, fallback = "") {
  if (process.env[key]) return process.env[key]!;
  if (!existsSync(".env")) return fallback;
  const line = readFileSync(".env", "utf8").split(/\r?\n/).find((item) => item.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).replace(/^"|"$/g, "") : fallback;
}

const executablePath = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((candidate) => candidate && existsSync(candidate));

assert.ok(executablePath, "请通过 CHROME_PATH 指定 Chrome");

async function setEditor(page: Page, text: string) {
  await page.evaluate(
    ({ selector, value }) => {
      const textarea = document.querySelector<HTMLTextAreaElement>(selector);
      if (!textarea) throw new Error("找不到正文编辑框");
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(textarea, value);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    },
    { selector: editor, value: text },
  );
}

async function main() {
  assert.equal(envValue("WECHAT_MOCK"), "1", "E2E 需要 WECHAT_MOCK=1");
  const email = envValue("ADMIN_EMAIL", "admin@inkset.local");
  const password = envValue("ADMIN_PASSWORD");
  assert.ok(password, "缺少 ADMIN_PASSWORD");

  const browser = await puppeteer.launch({ executablePath, headless: true });
  const context = await browser.createBrowserContext();
  let draftId: string | null = null;

  try {
    const page = await context.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto(`${base}/`, { waitUntil: "load" });
    const login = await page.evaluate(
      async ({ email, password }) => {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        return { status: response.status, body: await response.json().catch(() => ({})) };
      },
      { email, password },
    );
    assert.equal(login.status, 200, `登录失败：${JSON.stringify(login.body)}`);
    await page.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await page.waitForFunction(
      (selector) => {
        const textarea = document.querySelector<HTMLTextAreaElement>(selector);
        return textarea !== null && !textarea.readOnly;
      },
      {},
      editor,
    );
    await page.waitForSelector("button[aria-label='同步到公众号']");

    await setEditor(page, "# 同步测试\n\n这是同步正文。");
    await page.waitForFunction(() =>
      document.querySelector(".theme-preview-content")?.textContent?.includes("同步测试"),
    );
    const input = await page.waitForSelector("input[type=file][multiple]");
    assert.ok(input);
    await input.uploadFile("docs/editor.png");
    await page.waitForFunction(() => {
      const image = document.querySelector<HTMLImageElement>(".theme-preview-content img");
      return Boolean(image && image.naturalWidth > 0);
    });

    await page.locator("button[aria-label='同步到公众号']").click();
    await page.waitForSelector("dialog[aria-label='同步到公众号'][open]");
    await page.waitForFunction(
      () => (document.querySelector("input[aria-label='文章标题']") as HTMLInputElement)?.value === "同步测试",
    );
    await page.locator("button::-p-text(创建微信草稿)").click();
    await page.waitForFunction(() =>
      document.querySelector("dialog[aria-label='同步到公众号']")?.textContent?.includes("已创建微信草稿"),
    );

    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const first = await prisma.weChatDraftSync.findFirstOrThrow({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
    });
    draftId = first.draftId;
    assert.equal(first.status, "synced");
    assert.ok(first.mediaId?.startsWith("mock-draft-"), "应创建模拟微信草稿");

    // 修改正文后更新同一篇微信草稿。
    await page.locator("button[aria-label='关闭同步面板']").click();
    const current = await page.$eval(editor, (element) => (element as HTMLTextAreaElement).value);
    await setEditor(page, `${current}\n\n更新后的正文。`);
    await page.locator("button[aria-label='同步到公众号']").click();
    await page.waitForFunction(
      () => document.querySelector("dialog[aria-label='同步到公众号']")?.textContent?.includes("更新微信草稿"),
    );
    await page.locator("button::-p-text(更新微信草稿)").click();
    await page.waitForFunction(() =>
      document.querySelector("dialog[aria-label='同步到公众号']")?.textContent?.includes("已更新微信草稿"),
    );
    const updated = await prisma.weChatDraftSync.findUniqueOrThrow({ where: { id: first.id } });
    assert.equal(updated.mediaId, first.mediaId, "再次同步应更新同一 media_id");

    // 模拟作者在微信后台改标题，下一次同步必须进入冲突提示。
    const mediaId = first.mediaId!;
    const remoteEdit = await page.evaluate(async (id) => {
      const response = await fetch("/api/wechat/mock/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaId: id, title: "后台改过的标题" }),
      });
      return response.status;
    }, mediaId);
    assert.equal(remoteEdit, 200);
    await page.locator("button[aria-label='关闭同步面板']").click();
    await page.locator("button[aria-label='同步到公众号']").click();
    await page.locator("button::-p-text(更新微信草稿)").click();
    await page.waitForFunction(() =>
      document.body.innerText.includes("微信端已有改动"),
    );
    const conflicted = await prisma.weChatDraftSync.findUniqueOrThrow({ where: { id: first.id } });
    assert.equal(conflicted.status, "conflict");

    await page.locator("button::-p-text(另存为新草稿)").click();
    await page.waitForFunction(() =>
      document.querySelector("dialog[aria-label='同步到公众号']")?.textContent?.includes("已另存为微信草稿"),
    );
    const forked = await prisma.weChatDraftSync.findUniqueOrThrow({ where: { id: first.id } });
    assert.notEqual(forked.mediaId, mediaId, "另存新稿应生成新的微信 media_id");

    // 访客拿不到配置，也看不到同步入口。
    const guestContext = await browser.createBrowserContext();
    const guest = await guestContext.newPage();
    await guest.goto(`${base}/typeset/vermilion-seal`, { waitUntil: "load" });
    await guest.waitForFunction(
      (selector) => document.querySelector<HTMLTextAreaElement>(selector) !== null,
      {},
      editor,
    );
    const guestConfig = await guest.evaluate(async () => {
      const response = await fetch("/api/wechat/config");
      return response.status;
    });
    assert.equal(guestConfig, 401);
    assert.equal(await guest.$$eval("button[aria-label='同步到公众号']", (items) => items.length), 0);
    await guestContext.close();

    console.log("PASS 公众号同步：创建、同一 media_id 更新、模拟后台改稿冲突、另存新稿、访客权限");
  } finally {
    await browser.close();
    if (draftId) {
      await prisma.weChatDraftSync.deleteMany({ where: { draftId } }).catch(() => undefined);
      await prisma.articleDraft.deleteMany({ where: { id: draftId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
