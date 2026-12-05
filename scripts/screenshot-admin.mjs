import puppeteer from "puppeteer-core";
import { existsSync, readFileSync } from "node:fs";

function loadEnv() {
  const text = readFileSync(".env", "utf8");
  return Object.fromEntries(
    text
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const index = line.indexOf("=");
        return [
          line.slice(0, index),
          line.slice(index + 1).replace(/^"|"$/g, ""),
        ];
      }),
  );
}

// Chrome 可执行文件：优先用环境变量，否则按平台探测常见安装位置
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((path) => typeof path === "string" && path.length > 0);

const executablePath = CHROME_CANDIDATES.find((path) => existsSync(path));

if (!executablePath) {
  console.error(
    "找不到 Chrome。请设置 CHROME_PATH 环境变量指向可执行文件，或安装 Chrome。",
  );
  process.exit(1);
}

const env = loadEnv();

const browser = await puppeteer.launch({
  executablePath,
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

// 隐藏 Next.js 开发指示器，避免截图里出现左下角角标
const hideDevOverlay = () =>
  page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

// 后台已改用角色登录：先用 Node 侧登录拿 Set-Cookie，再注入浏览器
const login = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    email: env.ADMIN_EMAIL ?? "admin@inkset.local",
    password: env.ADMIN_PASSWORD,
  }),
});
if (!login.ok) {
  console.error("后台登录失败，检查 .env 里的 ADMIN_EMAIL / ADMIN_PASSWORD", login.status);
  process.exit(1);
}
const sessionPair = (login.headers.getSetCookie?.() ?? [])
  .map((item) => item.split(";")[0])
  .find((item) => item.startsWith("inkset_session="));
if (!sessionPair) {
  console.error("登录没有返回会话 cookie");
  process.exit(1);
}
const [, sessionValue] = sessionPair.split("=");
await page.setCookie({
  name: "inkset_session",
  value: sessionValue,
  url: BASE,
  httpOnly: true,
  sameSite: "Lax",
});

await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(
  () =>
    document.body.innerText.includes("主题管理") ||
    document.body.innerText.includes("进入管理后台"),
  { timeout: 15000 },
);
await new Promise((resolve) => setTimeout(resolve, 1200));
await hideDevOverlay();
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
await hideDevOverlay();
await page.screenshot({ path: "docs/editor.png" });
const hasPreview = await page.evaluate(
  () => !!document.querySelector('section[style*="background"]'),
);
console.log("editor preview rendered:", hasPreview);
console.log("errors:", errors.length ? errors.slice(0, 10) : "none");

await browser.close();
