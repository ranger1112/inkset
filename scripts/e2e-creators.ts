import { PrismaClient } from "@prisma/client";
import { seedThemes } from "../src/lib/themes";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";
const prisma = new PrismaClient();

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` → ${JSON.stringify(detail)}`}`);
  if (!ok) failures += 1;
}

function cookieValue(response: Response, name: string): string | null {
  const pair = (response.headers.getSetCookie?.() ?? [])
    .map((item) => item.split(";")[0])
    .find((item) => item.startsWith(`${name}=`));
  if (!pair) return null;
  return pair.slice(name.length + 1) || null;
}

async function json(response: Response) {
  return response.json().catch(() => ({}));
}

async function main() {
  const stamp = Date.now();
  const password = "e2e-creator-pass-1";
  const email = `creator-p2+${stamp}@example.com`;

  // ── 1. 注册后自动获得 handle ──
  const register = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, name: "排版师小王", password }),
  });
  const registered = await json(register);
  check("注册返回 handle", typeof registered.user?.handle === "string" && registered.user.handle.length > 0, registered.user);

  const handle = registered.user?.handle as string;
  check("handle 符合格式", /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/.test(handle), handle);

  // 中文名转不出 ASCII，应该落到 user-xxxxx
  check("中文名回退到 user- 前缀", handle.startsWith("user-"), handle);

  // ── 2. 验证并登录 ──
  const token = new URL(registered.devVerifyUrl).searchParams.get("token") ?? "";
  await fetch(`${BASE}/api/auth/verify-email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });

  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookie = cookieValue(login, "inkset_session");
  const auth = {
    cookie: `inkset_session=${cookie}`,
    "content-type": "application/json",
  };

  // ── 3. 空主页可访问 ──
  const emptyProfile = await fetch(`${BASE}/u/${handle}`);
  check("创作者主页可访问", emptyProfile.status === 200, emptyProfile.status);
  const emptyHtml = await emptyProfile.text();
  check("主页显示还没有作品", emptyHtml.includes("还没有公开的作品"), "missing placeholder");

  // ── 4. 不存在的 handle → 404 ──
  const missing = await fetch(`${BASE}/u/definitely-not-a-real-handle-${stamp}`);
  check("不存在的 handle 404", missing.status === 404, missing.status);

  // ── 5. 非法 handle 格式 → 404 ──
  const badHandle = await fetch(`${BASE}/u/${encodeURIComponent("Bad_Handle!")}`);
  check("非法 handle 404", badHandle.status === 404, badHandle.status);

  // ── 6. 投稿 → 待审时不出现在主页 ──
  const slug = `e2e-creator-${stamp}`;
  const create = await fetch(`${BASE}/api/workspace/themes`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      ...JSON.parse(JSON.stringify(seedThemes[0])),
      slug,
      name: "小王的第一套主题",
      description: "创作者主页测试",
    }),
  });
  const created = await json(create);
  const themeId = created.theme?.id as string;
  check("创建草稿 201", create.status === 201, create.status);

  await fetch(`${BASE}/api/workspace/themes/${themeId}/submit`, {
    method: "POST",
    headers: auth,
  });

  const pendingProfile = await fetch(`${BASE}/u/${handle}`);
  const pendingHtml = await pendingProfile.text();
  check("待审主题不出现在公开主页", !pendingHtml.includes("小王的第一套主题"), "leaked pending theme");

  // ── 7. 管理员通过后出现在主页 ──
  const adminLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL ?? "admin@inkset.local", password: ADMIN_PASSWORD }),
  });
  const adminCookie = cookieValue(adminLogin, "inkset_session");
  const adminAuth = {
    cookie: `inkset_session=${adminCookie}`,
    "content-type": "application/json",
  };

  const approve = await fetch(`${BASE}/api/admin/themes/${themeId}/approve`, {
    method: "POST",
    headers: adminAuth,
  });
  check("审核通过 200", approve.status === 200, approve.status);

  const publishedProfile = await fetch(`${BASE}/u/${handle}`);
  const publishedHtml = await publishedProfile.text();
  check("已发布主题出现在主页", publishedHtml.includes("小王的第一套主题"), "missing published theme");
  check("主页显示作者名", publishedHtml.includes("排版师小王"), "missing creator name");

  // ── 8. 公开主题接口带 owner ──
  const publicTheme = await fetch(`${BASE}/api/themes/${slug}`);
  const publicBody = await json(publicTheme);
  check("公开接口返回 handle", publicBody.theme?.owner?.handle === handle, publicBody.theme?.owner);
  check("公开接口不泄露邮箱", !JSON.stringify(publicBody).includes("@example.com"), "email leaked");

  // ── 9. 收藏页 ──
  // 登录用户收藏主题
  const favPut = await fetch(`${BASE}/api/favorites/${slug}`, {
    method: "PUT",
    headers: auth,
  });
  check("收藏 200", favPut.status === 200, favPut.status);

  const favPage = await fetch(`${BASE}/favorites`, { headers: auth });
  check("收藏页可访问", favPage.status === 200, favPage.status);
  const favHtml = await favPage.text();
  check("收藏页列出该主题", favHtml.includes("小王的第一套主题"), "missing favorite");

  // 匿名收藏页
  const guestFav = await fetch(`${BASE}/api/favorites/${seedThemes[1].slug}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
  });
  const guestCookie = cookieValue(guestFav, "inkset_guest");
  const guestFavPage = await fetch(`${BASE}/favorites`, {
    headers: { cookie: `inkset_guest=${guestCookie}` },
  });
  const guestHtml = await guestFavPage.text();
  check("游客收藏页也生效", guestHtml.includes(seedThemes[1].name), "missing guest favorite");

  // ── 清理 ──
  await prisma.theme.deleteMany({ where: { slug } });
  await prisma.user.deleteMany({ where: { email } });
  // guestCookie 可能是 null。`where: { guestId: null }` 会匹配所有登录用户
  // 的收藏（它们的 guestId 就是 null），一次误操作能清空全库收藏。
  if (guestCookie) {
    await prisma.favorite.deleteMany({ where: { guestId: guestCookie } });
    await prisma.theme.updateMany({
      where: { slug: seedThemes[1].slug },
      data: { favorites: 0 },
    });
  }
  console.log("cleanup done");
}

main()
  .catch((error) => {
    console.error(error);
    failures += 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    if (failures > 0) {
      console.error(`${failures} 项失败`);
      process.exit(1);
    }
    console.log("全部通过");
  });
