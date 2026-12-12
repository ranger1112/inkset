import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import puppeteer from "puppeteer-core";
import { hashPassword } from "../src/lib/auth/password";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const marker = "登录交接测试XYZ";
const topMarker = "顶栏登录测试XYZ";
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
  const prisma = new PrismaClient();
  const email = `login-handoff-${randomUUID()}@example.test`;
  const password = randomUUID();
  let ownerId: string | undefined;

  const browser = await puppeteer.launch({ executablePath, headless: true });
  try {
    const owner = await prisma.user.create({
      data: {
        email,
        name: "登录交接测试",
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(password),
      },
      select: { id: true },
    });
    ownerId = owner.id;

    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    try {
      await page.evaluateOnNewDocument(() => {
        try {
          if (!sessionStorage.getItem("e2e-login-handoff-fixture")) {
            localStorage.clear();
            sessionStorage.setItem("e2e-login-handoff-fixture", "1");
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

      await page.locator("textarea[aria-label='Markdown 正文']").fill(
        `# ${marker}\n\n登录后要把这篇正文接回来。`,
      );
      await page.locator("input[aria-label='页面背景色值']").fill("#abcdef");
      await page.waitForFunction(() =>
        localStorage
          .getItem("inkset:typeset-variant:vermilion-seal")
          ?.includes("#abcdef"),
      );

      const saveButton = "button::-p-text(存成我的风格)";
      await page.locator(saveButton).click();
      await page.waitForSelector("[role='dialog'][aria-label='登录']");
      assert.equal(
        await page.evaluate(() => document.activeElement?.getAttribute("type")),
        "email",
        "登录弹窗打开后焦点应落在邮箱输入框",
      );
      for (const selector of ["a[href^='/register']", "a[href^='/forgot-password']"]) {
        const href = await page.$eval(
          `[role='dialog'][aria-label='登录'] ${selector}`,
          (element) => element.getAttribute("href") ?? "",
        );
        assert.ok(href.includes("next="), `登录弹窗的 ${selector} 应携带回程参数`);
      }

      await page.keyboard.press("Escape");
      await page.waitForFunction(
        () => !document.querySelector("[role='dialog'][aria-label='登录']"),
      );
      assert.ok(
        await page.evaluate(() =>
          document.activeElement?.textContent?.includes("存成我的风格"),
        ),
        "关闭登录弹窗后焦点应还给保存按钮",
      );

      await page.locator(saveButton).click();
      await page.waitForSelector("[role='dialog'][aria-label='登录']");
      await page.locator("[role='dialog'][aria-label='登录'] input[type='email']").fill(email);
      await page.locator("[role='dialog'][aria-label='登录'] input[type='password']").fill(password);
      await page.locator("[role='dialog'][aria-label='登录'] button[type='submit']").click();

      await page.waitForSelector("[role='dialog'][aria-label='保存风格']", {
        timeout: 20000,
      });
      await page.waitForFunction(
        (text) =>
          document
            .querySelector<HTMLTextAreaElement>("textarea[aria-label='Markdown 正文']")
            ?.value.includes(text),
        {},
        marker,
      );
      await page.waitForFunction(
        () =>
          (document.querySelector("input[aria-label='页面背景色值']") as HTMLInputElement)
            ?.value === "#abcdef",
      );
      assert.equal(
        await page.evaluate(() => new URL(location.href).searchParams.has("save")),
        false,
        "保存弹窗打开后应清掉一次性的 save 参数",
      );

      await page.locator("[role='dialog'][aria-label='保存风格'] button::-p-text(取消)").click();
      await page.waitForFunction(
        () => new URL(location.href).searchParams.has("draft"),
        { timeout: 15000 },
      );
      const draft = await prisma.articleDraft.findFirst({
        where: { userId: owner.id, markdown: { contains: marker } },
        select: { id: true, markdown: true },
      });
      assert.ok(draft, "登录交接后应自动保存出包含当前正文的云端草稿");
      await page.waitForFunction(
        () => document.body.innerText.includes("已同步到云端"),
        { timeout: 15000 },
      );

      console.log("PASS 登录弹窗焦点、正文交接恢复、微调保留、保存动作自动续上");
    } finally {
      await context.close().catch(() => undefined);
    }

    // 顶栏登录：不带保存意图，也要把正文与微调带回原文档
    const topContext = await browser.createBrowserContext();
    try {
      const page = await topContext.newPage();
      await page.evaluateOnNewDocument(() => {
        try {
          if (!sessionStorage.getItem("e2e-top-login-fixture")) {
            localStorage.clear();
            sessionStorage.setItem("e2e-top-login-fixture", "1");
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
      await page.locator("textarea[aria-label='Markdown 正文']").fill(
        `# ${topMarker}\n\n顶栏登录也要把这篇正文带回来。`,
      );
      await page.locator("input[aria-label='字号']").fill("21");
      await page.keyboard.press("Tab");
      await page.waitForFunction(
        (text) => localStorage.getItem("inkset:draft")?.includes(text),
        {},
        topMarker,
      );
      const loginLink = ".typeset-shell a[aria-label='登录']";
      await page.waitForFunction((selector) => {
        const href = document.querySelector(selector)?.getAttribute("href") ?? "";
        return decodeURIComponent(href).includes("local=");
      }, {}, loginLink);

      await page.locator(loginLink).click();
      await page.waitForFunction(() => location.pathname === "/login");
      const next = await page.evaluate(
        () => new URL(location.href).searchParams.get("next") ?? "",
      );
      assert.ok(next.startsWith("/typeset/vermilion-seal"), "登录页应带回原文档");
      assert.ok(next.includes("local="), "回程应带上未登录文档 id");

      await page.locator("input[type='email']").fill(email);
      await page.locator("input[type='password']").fill(password);
      await page.locator("button[type='submit']").click();
      await page.waitForFunction(() => location.pathname === "/typeset/vermilion-seal", {
        timeout: 20000,
      });
      await page.waitForFunction(
        (text) =>
          document
            .querySelector<HTMLTextAreaElement>("textarea[aria-label='Markdown 正文']")
            ?.value.includes(text),
        {},
        topMarker,
      );
      await page.waitForFunction(
        () =>
          (document.querySelector("input[aria-label='字号']") as HTMLInputElement)?.value === "21",
      );
      assert.equal(
        await page.evaluate(() =>
          Boolean(document.querySelector("[role='dialog'][aria-label='保存风格']")),
        ),
        false,
        "普通顶栏登录不应触发保存弹窗",
      );

      // 保存风格后刷新：地址仍指向同一风格，不能重复建副本
      await page.locator("button::-p-text(存成我的风格)").click();
      await page.waitForSelector("[role='dialog'][aria-label='保存风格']");
      await page.locator("input[aria-label='风格名称']").fill("刷新不重复");
      await page
        .locator("[role='dialog'][aria-label='保存风格'] button::-p-text(保存)")
        .click();
      await page.waitForFunction(
        () => new URL(location.href).searchParams.has("variant"),
        { timeout: 15000 },
      );
      const variantId = new URL(page.url()).searchParams.get("variant");
      assert.ok(variantId, "保存后地址应带上风格 id");
      assert.equal(
        await prisma.userVariant.count({ where: { userId: owner.id } }),
        1,
        "首次保存应只建一个风格",
      );
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(
        () => document.querySelector("textarea[aria-label='Markdown 正文']") !== null,
      );
      assert.equal(
        new URL(page.url()).searchParams.get("variant"),
        variantId,
        "刷新后地址应保持同一风格",
      );
      assert.equal(
        await prisma.userVariant.count({ where: { userId: owner.id } }),
        1,
        "刷新不应重复创建风格",
      );
      assert.equal(
        await page.evaluate(() =>
          Boolean(document.querySelector("[role='dialog'][aria-label='保存风格']")),
        ),
        false,
        "刷新不应重新打开命名弹窗",
      );

      console.log("PASS 顶栏登录携带正文与微调回程，且不触发保存；刷新不重复建风格");
    } finally {
      await topContext.close().catch(() => undefined);
    }

    // 注册 / 找回页右上角站头登录入口也要保留 next
    const navContext = await browser.createBrowserContext();
    try {
      const page = await navContext.newPage();
      await page.setViewport({ width: 1500, height: 1000 });
      const returnPath = `/typeset/vermilion-seal?local=${"c".repeat(32)}`;
      for (const route of ["/register", "/forgot-password"]) {
        await page.goto(`${base}${route}?next=${encodeURIComponent(returnPath)}`, {
          waitUntil: "load",
        });
        const headerLogin = "body > header a[aria-label='登录']";
        await page.waitForSelector(headerLogin);
        await page.locator(headerLogin).click();
        await page.waitForFunction(() => location.pathname === "/login");
        assert.equal(
          await page.evaluate(
            () => new URL(location.href).searchParams.get("next"),
          ),
          returnPath,
          `${route} 站头登录应保留回程`,
        );
      }
      console.log("PASS 注册 / 找回页站头登录保留回程");
    } finally {
      await navContext.close().catch(() => undefined);
    }

    // 找回密码回程：重置邮件链接里带 next，重置成功后回到原文档
    const resetContext = await browser.createBrowserContext();
    try {
      const page = await resetContext.newPage();
      await page.setViewport({ width: 1500, height: 1000 });
      const returnPath = `/typeset/paper-minimal?local=${"b".repeat(32)}`;
      await page.goto(
        `${base}/forgot-password?next=${encodeURIComponent(returnPath)}`,
        { waitUntil: "load" },
      );
      await page.locator("input[type='email']").fill(email);
      await page.locator("button[type='submit']").click();
      await page.waitForSelector("a[href*='/reset-password']", { timeout: 15000 });
      await page.locator("a::-p-text(开发模式：直接打开重置链接)").click();
      await page.waitForFunction(() => location.pathname === "/reset-password");
      assert.equal(
        await page.evaluate(
          () => new URL(location.href).searchParams.get("next"),
        ),
        returnPath,
        "重置页应保留回程参数",
      );

      const newPassword = `${password}-reset`;
      const passwordFields = await page.$$("input[type='password']");
      assert.equal(passwordFields.length, 2, "重置页应有两个密码输入框");
      await passwordFields[0].focus();
      await page.keyboard.type(newPassword);
      await passwordFields[1].focus();
      await page.keyboard.type(newPassword);
      await page.locator("button[type='submit']").click();
      await page.waitForFunction(
        (path) => location.pathname === new URL(path, location.origin).pathname,
        { timeout: 20000 },
        returnPath,
      );
      console.log("PASS 找回密码邮件带回程，重置后回到原文档");
    } finally {
      await resetContext.close().catch(() => undefined);
    }
  } finally {
    if (ownerId) await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
