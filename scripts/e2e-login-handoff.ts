import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import puppeteer from "puppeteer-core";
import { hashPassword } from "../src/lib/auth/password";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const marker = "登录交接测试XYZ";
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
        {},
        { timeout: 15000 },
      );
      const draft = await prisma.articleDraft.findFirst({
        where: { userId: owner.id, markdown: { contains: marker } },
        select: { id: true, markdown: true },
      });
      assert.ok(draft, "登录交接后应自动保存出包含当前正文的云端草稿");

      console.log("PASS 登录弹窗焦点、正文交接恢复、微调保留、保存动作自动续上");
    } finally {
      await context.close().catch(() => undefined);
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
