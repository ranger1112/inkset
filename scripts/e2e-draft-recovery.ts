import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import puppeteer, { type BrowserContext, type Page } from "puppeteer-core";
import { hashPassword } from "../src/lib/auth/password";
import { SAMPLE_MARKDOWN } from "../src/lib/sample";

// E2E_BASE_URL 指向连接同一测试库的站点。仅创建、清理本次生成的测试账号。
const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const themeSlug = "paper-minimal";
const editor = 'textarea[aria-label="Markdown 正文"]';
const prisma = new PrismaClient();

async function expectText(page: Page, text: string) {
  // reload 后后台标签页的执行上下文切换偶尔会让 waitForFunction 错过更新；
  // 直接轮询当前 document，比挂在旧上下文上更稳。
  const deadline = Date.now() + 10000;
  let actual: string | null = null;
  while (Date.now() < deadline) {
    actual = await page.evaluate(
      selector => document.querySelector<HTMLTextAreaElement>(selector)?.value ?? null,
      editor,
    );
    if (actual === text) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  // 只报告本测试生成的短文本，便于区分串稿、空稿和回到示例。
  throw new Error(
    `正文不一致，预期 ${JSON.stringify(text.slice(0, 35))}，读到 ${JSON.stringify(actual?.slice(0, 35))}`,
  );
}

async function shortcut(page: Page, key: "a" | "s") {
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.down(modifier);
  try {
    await page.keyboard.press(key);
  } finally {
    await page.keyboard.up(modifier);
  }
}

async function enterText(page: Page, text: string) {
  await page.waitForSelector(`${editor}:not([readonly])`);
  await page.focus(editor);
  await shortcut(page, "a");
  await page.keyboard.sendCharacter(text);
  await expectText(page, text);
}

async function clickButton(page: Page, text: string) {
  await page.locator(`button::-p-text(${text})`).setTimeout(6000).click();
}

async function dropSaveReply(page: Page, method: "POST" | "PATCH", path: string) {
  await page.evaluate(({ method, path }) => {
    const fetchRequest = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await fetchRequest(input, init);
      if (input === path && init?.method === method && response.ok) {
        window.fetch = fetchRequest;
        throw new TypeError("测试：服务器已写入，但浏览器没有收到回执");
      }
      return response;
    };
  }, { method, path });
}

async function checkUncreatedTabs(ctx: BrowserContext, ownerId: string) {
  const drafts = ["第一篇新稿的离线正文", "第二篇新稿的离线正文"];
  const tabs = await Promise.all(drafts.map(() => ctx.newPage()));
  let offline = true;
  try {
    for (const tab of tabs) {
      await tab.setRequestInterception(true);
      tab.on("request", req => {
        if (offline && req.method() === "POST" && new URL(req.url()).pathname === "/api/drafts") {
          void req.abort("internetdisconnected");
        } else {
          void req.continue();
        }
      });
      await tab.goto(`${base}/typeset/${themeSlug}`, { waitUntil: "load" });
    }
    for (const [i, tab] of tabs.entries()) {
      await tab.bringToFront();
      await enterText(tab, drafts[i]);
      await shortcut(tab, "s");
      await tab.waitForFunction(() => document.body.innerText.includes("保存失败"));
    }
    for (const [i, tab] of tabs.entries()) {
      await tab.reload({ waitUntil: "load" });
      await expectText(tab, drafts[i]);
    }
    offline = false;
    for (const tab of tabs) {
      await tab.bringToFront();
      await shortcut(tab, "s");
      await tab.waitForFunction(() => new URLSearchParams(location.search).has("draft"));
    }
    const ids = tabs.map(tab => new URL(tab.url()).searchParams.get("draft"));
    assert.notEqual(ids[0], ids[1]);
    const rows = await prisma.articleDraft.findMany({
      where: { userId: ownerId, markdown: { in: drafts } }, select: { markdown: true },
    });
    assert.deepEqual(rows.map(r => r.markdown).sort(), [...drafts].sort());
    console.log("PASS 同主题双标签离线新稿分别恢复正文，联网后各自建立云稿");
  } finally {
    await Promise.all(tabs.map(tab => tab.close()));
  }
}

async function checkDeletedDraft(ctx: BrowserContext, ownerId: string) {
  const original = "在另一设备删除前的原文";
  const previous = "本机独有、清空之前写下的内容";
  const draft = await prisma.articleDraft.create({ data: { userId: ownerId, themeSlug, markdown: original } });
  const tab = await ctx.newPage();
  try {
    await tab.goto(`${base}/typeset/${themeSlug}?draft=${draft.id}`, { waitUntil: "load" });
    await expectText(tab, original);
    await prisma.articleDraft.delete({ where: { id: draft.id, userId: ownerId } });
    await enterText(tab, previous);
    const missing = tab.waitForResponse(r => r.request().method() === "PATCH" &&
      new URL(r.url()).pathname === `/api/drafts/${draft.id}` && r.status() === 404);
    await tab.locator("button[aria-label='清空正文']").click();
    await shortcut(tab, "s");
    await missing;
    await tab.reload({ waitUntil: "load" });
    await expectText(tab, "");
    assert.equal(await prisma.articleDraft.count({ where: { userId: ownerId, id: draft.id } }), 0);
    await clickButton(tab, "另存为新草稿");
    await tab.waitForFunction(oldId => {
      const id = new URLSearchParams(location.search).get("draft");
      return Boolean(id && id !== oldId);
    }, {}, draft.id);
    const copyId = new URL(tab.url()).searchParams.get("draft");
    assert.ok(copyId);
    await tab.reload({ waitUntil: "load" });
    await tab.locator("button[aria-label='撤销整篇替换']").click();
    await expectText(tab, previous);
    await tab.waitForFunction(() => document.body.innerText.includes("已同步到云端"));
    assert.equal((await prisma.articleDraft.findUniqueOrThrow({ where: { id: copyId } })).markdown, previous);
    console.log("PASS 云稿被其他设备删除后能从原地址恢复空正文、另存新稿并撤销");
  } finally {
    await tab.close();
  }
}

async function main() {
  const chrome = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find(p => p && existsSync(p));
  assert.ok(chrome, "请通过 CHROME_PATH 指定 Chrome");
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
  const email = `draft-recovery-${randomUUID()}@example.test`;
  const password = randomUUID();
  let ownerId: string | undefined;
  try {
    const owner = await prisma.user.create({
      data: { email, name: "草稿恢复测试", emailVerifiedAt: new Date(), passwordHash: await hashPassword(password) },
      select: { id: true },
    });
    ownerId = owner.id;
    const original = "第一篇的云端原文";
    const second = "同一主题的另一篇正文";
    const [a, b] = await Promise.all([original, second].map(markdown =>
      prisma.articleDraft.create({ data: { userId: owner.id, themeSlug, markdown } }),
    ));
    const route = (id: string) => `${base}/typeset/${themeSlug}?draft=${id}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.goto(`${base}/login`, { waitUntil: "load" });
    const status = await page.evaluate(async credentials => {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(credentials),
      });
      return response.status;
    }, { email, password });
    assert.equal(status, 200, "临时测试账号登录");

    let blockSaves = true;
    let holdNextPatch = false;
    const apiPath = `/api/drafts/${a.id}`;
    await page.setRequestInterception(true);
    page.on("request", request => {
      const patch = request.method() === "PATCH" && new URL(request.url()).pathname === apiPath;
      if (patch && holdNextPatch) {
        holdNextPatch = false; // 测试稍后放行这一笔请求。
        return;
      }
      if (patch && blockSaves) void request.abort("internetdisconnected");
      else void request.continue();
    });
    const stored = () => prisma.articleDraft.findUniqueOrThrow({ where: { id: a.id }, select: { markdown: true } });
    async function expectSaved(text: string) {
      await page.waitForFunction(() => Array.from(document.querySelectorAll("span"))
        .some(el => /^已保存\s/.test(el.textContent?.trim() ?? "")));
      assert.equal((await stored()).markdown, text);
    }

    await page.goto(route(a.id), { waitUntil: "load" });
    await expectText(page, original);
    const pending = original + "\n断网后输入的最后一句。";
    await enterText(page, pending);
    await page.waitForFunction(() => document.body.innerText.includes("保存失败"));
    await page.goto(route(b.id), { waitUntil: "load" });
    await expectText(page, second);
    await page.goto(route(a.id), { waitUntil: "load" });
    await expectText(page, pending);
    assert.equal((await stored()).markdown, original);
    blockSaves = false;
    await shortcut(page, "s");
    await expectSaved(pending);
    console.log("PASS 同主题草稿隔离，保存失败的本机正文重开后能同步");

    // 两种整篇替换都发生在自动保存之前，恢复点必须包含最后一次键入。
    for (const [action, replaced, label] of [
      ["清空", "", "清空正文"],
      ["恢复示例", SAMPLE_MARKDOWN, "恢复示例正文"],
    ] as const) {
      const latest = pending + `\n${action}前刚打完的字`;
      await enterText(page, latest);
      await page.locator(`button[aria-label='${label}']`).click();
      await expectText(page, replaced);
      await expectSaved(replaced);
      await page.goto(route(b.id), { waitUntil: "load" });
      await expectText(page, second);
      assert.equal(await page.evaluate(() => Array.from(document.querySelectorAll("button"))
        .some(button => button.getAttribute("aria-label") === "撤销整篇替换" && !button.disabled)), false);
      await page.goto(route(a.id), { waitUntil: "load" });
      await expectText(page, replaced);
      await page.locator("button[aria-label='撤销整篇替换']").click();
      await expectText(page, latest);
      await expectSaved(latest);
      console.log(`PASS ${action}并同步后重新打开，仍可撤销并保存原文`);
    }

    const remote = "另一设备后来保存的正文";
    await prisma.articleDraft.update({ where: { id: a.id }, data: { markdown: remote } });
    await page.reload({ waitUntil: "load" });
    await expectText(page, remote);
    console.log("PASS 已确认保存的本机内容不会覆盖后续云端修改");

    holdNextPatch = true;
    const firstRequest = page.waitForRequest(r => r.method() === "PATCH" && new URL(r.url()).pathname === apiPath);
    await enterText(page, "发送中的正文");
    await shortcut(page, "s");
    const held = await firstRequest;
    const newest = "旧请求尚未返回时新增的最后一句";
    await enterText(page, newest);
    blockSaves = true;
    await held.continue();
    await page.waitForFunction(() => document.body.innerText.includes("保存失败"));
    assert.equal((await stored()).markdown, "发送中的正文");
    await page.reload({ waitUntil: "load" });
    await expectText(page, newest);
    blockSaves = false;
    await shortcut(page, "s");
    await expectSaved(newest);
    console.log("PASS 旧的云端确认不会清掉后来输入的那一版");

    for (const keepLocal of [false, true]) {
      const localText = `离线编辑 ${keepLocal}`;
      const cloudText = `其他设备编辑 ${keepLocal}`;
      blockSaves = true;
      await enterText(page, localText);
      await page.waitForFunction(() => document.body.innerText.includes("保存失败"));
      await prisma.articleDraft.update({ where: { id: a.id }, data: { markdown: cloudText } });
      blockSaves = false;
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => Array.from(document.querySelectorAll("button"))
        .some(button => button.textContent?.includes("保留云端版本")));
      assert.equal((await stored()).markdown, cloudText);
      await clickButton(page, keepLocal ? "恢复本地版本" : "保留云端版本");
      await expectText(page, keepLocal ? localText : cloudText);
      if (keepLocal) await expectSaved(localText);
      await page.reload({ waitUntil: "load" });
      await expectText(page, keepLocal ? localText : cloudText);
    }
    console.log("PASS 本地和云端都改动时，可以分别选择保留云端或恢复本地版本");

    // 让服务器正常完成首次 POST，只丢掉浏览器收到的响应，再刷新并从页面重试。
    await page.goto(`${base}/typeset/${themeSlug}`, { waitUntil: "load" });
    await expectText(page, SAMPLE_MARKDOWN);
    await dropSaveReply(page, "POST", "/api/drafts");
    const newText = "新稿刚输入的最后一句";
    await enterText(page, newText);
    await page.locator("button[aria-label='清空正文']").click();
    await page.waitForFunction(() => document.body.innerText.includes("保存失败"));
    assert.equal(await prisma.articleDraft.count({ where: { userId: owner.id } }), 3);
    await page.reload({ waitUntil: "load" });
    await expectText(page, "");
    await page.waitForFunction(() => new URLSearchParams(location.search).has("draft"));
    const createdId = new URL(page.url()).searchParams.get("draft");
    assert.ok(createdId);
    assert.equal(await prisma.articleDraft.count({ where: { userId: owner.id } }), 3);
    await page.reload({ waitUntil: "load" });
    await page.locator("button[aria-label='撤销整篇替换']").click();
    await expectText(page, newText);
    await page.waitForFunction(() => document.body.innerText.includes("已同步到云端"));
    assert.equal((await prisma.articleDraft.findUniqueOrThrow({ where: { id: createdId } })).markdown, newText);
    console.log("PASS 首次响应丢失后重试仍为同一篇草稿，撤销记录随草稿迁移");

    for (const method of ["POST", "PATCH"] as const) {
      await page.goto(method === "POST" ? `${base}/typeset/${themeSlug}` : route(b.id), { waitUntil: "load" });
      await dropSaveReply(page, method, method === "POST" ? "/api/drafts" : `/api/drafts/${b.id}`);
      await enterText(page, `${method} 服务器已收到的中间版`);
      await shortcut(page, "s");
      await page.waitForFunction(() => document.body.innerText.includes("保存失败"));
      const afterLoss = `${method} 未收到回执时继续写的最新版`;
      await enterText(page, afterLoss);
      await page.reload({ waitUntil: "load" });
      await expectText(page, afterLoss);
      await page.waitForFunction(() => document.body.innerText.includes("已同步到云端"));
      const id = new URL(page.url()).searchParams.get("draft");
      assert.ok(id);
      assert.equal((await prisma.articleDraft.findUniqueOrThrow({ where: { id } })).markdown, afterLoss);
      assert.equal(await prisma.articleDraft.count({ where: { userId: ownerId, markdown: `${method} 服务器已收到的中间版` } }), 0);
      console.log(`PASS ${method} 回执丢失后继续编辑，刷新可同步最新版`);
    }

    for (const [method, status, overLimit] of [
      ["POST", 400, "x".repeat(200_001)],
      ["PATCH", 413, "字".repeat(350_000)],
    ] as const) {
      const path = method === "POST" ? "/api/drafts" : `/api/drafts/${b.id}`;
      await page.goto(method === "POST" ? `${base}/typeset/${themeSlug}` : route(b.id), { waitUntil: "load" });
      const rejected = page.waitForResponse(r => r.request().method() === method && new URL(r.url()).pathname === path);
      await enterText(page, overLimit);
      assert.equal((await rejected).status(), status);
      await page.waitForFunction(() => document.body.innerText.includes("保存失败"));

      const corrected = "已修正正文";
      await enterText(page, corrected);
      const retry = page.waitForResponse(r => r.request().method() === method && new URL(r.url()).pathname === path);
      await page.reload({ waitUntil: "load" });
      await expectText(page, corrected);
      const response = await retry;
      const submitted = JSON.parse(await response.request().fetchPostData() ?? "{}").markdown;
      assert.equal(submitted?.length, corrected.length, `${method} 重试应发送修正后的字数`);
      assert.equal(submitted, corrected);
      assert.equal(response.status(), method === "POST" ? 201 : 200);
      await page.waitForFunction(() => document.body.innerText.includes("已同步到云端"));
      const id = new URL(page.url()).searchParams.get("draft");
      assert.ok(id);
      assert.equal((await prisma.articleDraft.findUniqueOrThrow({ where: { id } })).markdown, corrected);
      console.log(`PASS ${method} 收到 ${status} 后，删短正文并刷新能保存修正稿`);
    }

    const guest = await browser.createBrowserContext();
    const guestPage = await guest.newPage();
    await guestPage.goto(`${base}/typeset/${themeSlug}`, { waitUntil: "load" });
    await expectText(guestPage, SAMPLE_MARKDOWN);
    await enterText(guestPage, "游客刚写下的原稿");
    await guestPage.locator("button[aria-label='清空正文']").click();
    await guestPage.reload({ waitUntil: "load" });
    await expectText(guestPage, "");
    await guestPage.locator("button[aria-label='撤销整篇替换']").click();
    await expectText(guestPage, "游客刚写下的原稿");
    console.log("PASS 游客可恢复空白草稿并撤销替换");

    await guestPage.locator("button[aria-label='清空正文']").click();
    // 现在登录只在需要保存时弹出：800px 视口先切到样式视图，再点保存入口。
    await guestPage.locator("nav[aria-label='排版视图'] button::-p-text(样式)").click();
    await clickButton(guestPage, "存成我的风格");
    await guestPage.waitForSelector("[role='dialog'][aria-label='登录']");
    await guestPage.locator("[role='dialog'][aria-label='登录'] input[type='email']").fill(email);
    await guestPage.locator("[role='dialog'][aria-label='登录'] input[type='password']").fill(password);
    await guestPage.locator("[role='dialog'][aria-label='登录'] button[type='submit']").click();
    await guestPage.waitForFunction(() => location.pathname.startsWith("/typeset/"));
    // 登录后保存动作自动续上；本用例只验证正文交接，先关掉命名弹窗。
    await guestPage.waitForSelector("[role='dialog'][aria-label='保存风格']");
    await guestPage.locator("[role='dialog'][aria-label='保存风格'] button::-p-text(取消)").click();
    await expectText(guestPage, "");
    await guestPage.locator("button[aria-label='撤销整篇替换']").click();
    await expectText(guestPage, "游客刚写下的原稿");
    await guestPage.waitForFunction(() => document.body.innerText.includes("已同步到云端"));
    assert.equal(await prisma.articleDraft.count({ where: { userId: owner.id, markdown: "游客刚写下的原稿" } }), 1);
    console.log("PASS 游客从保存入口登录后可继续原稿，空正文和撤销点都保留");

    await checkUncreatedTabs(ctx, owner.id);
    await checkDeletedDraft(ctx, owner.id);
  } finally {
    await browser.close();
    if (ownerId) await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
