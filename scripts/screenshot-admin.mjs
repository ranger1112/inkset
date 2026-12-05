import puppeteer from "puppeteer-core";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, "")];
    }),
);

const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});

const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1200 });

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});
page.on("response", (response) => {
  if (response.status() >= 400) {
    errors.push(`http ${response.status()}: ${response.url()}`);
  }
});

await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
await page.evaluate(
  (token) => sessionStorage.setItem("themedock:admin-token", token),
  env.ADMIN_TOKEN,
);
await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(
  () =>
    document.body.innerText.includes("主题管理") ||
    document.body.innerText.includes("进入管理后台"),
  { timeout: 15000 },
);
await new Promise((resolve) => setTimeout(resolve, 1200));
await page.screenshot({ path: "docs/admin.png" });
const adminText = await page.evaluate(() => document.body.innerText);
console.log("admin text:", adminText.slice(0, 200).replace(/\n/g, " | "));

await page.goto(`${BASE}/admin/themes/new`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(
  () => document.body.innerText.includes("新建主题"),
  { timeout: 15000 },
);
await page.waitForFunction(
  () => !!document.querySelector('section[style*="background"]'),
  { timeout: 15000 },
);
await new Promise((resolve) => setTimeout(resolve, 800));
await page.screenshot({ path: "docs/editor.png" });
const hasPreview = await page.evaluate(
  () => !!document.querySelector('section[style*="background"]'),
);
console.log("editor preview rendered:", hasPreview);
console.log("errors:", errors.length ? errors.slice(0, 10) : "none");

await browser.close();
