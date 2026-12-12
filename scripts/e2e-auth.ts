import { PrismaClient } from "@prisma/client";
import { seedThemes } from "../src/lib/themes";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const prisma = new PrismaClient();

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` → ${JSON.stringify(detail)}`}`);
  if (!ok) failures += 1;
}

function cookieFrom(response: Response): string {
  return (response.headers.getSetCookie?.() ?? [])
    .map((item) => item.split(";")[0])
    .join("; ");
}

function cookieValue(response: Response, name: string): string | null {
  const pair = (response.headers.getSetCookie?.() ?? [])
    .map((item) => item.split(";")[0])
    .find((item) => item.startsWith(`${name}=`));
  if (!pair) return null;
  const value = pair.slice(name.length + 1);
  return value || null;
}

async function json(response: Response) {
  return response.json().catch(() => ({}));
}

async function main() {
  const stamp = Date.now();
  const password = "e2e-password-123456";
  const newPassword = "e2e-password-654321";

  const themeSlug = seedThemes[0].slug;
  const theme = await prisma.theme.findFirst({
    where: { slug: themeSlug },
    select: { id: true, favorites: true },
  });
  if (!theme) {
    throw new Error(`种子主题 ${themeSlug} 不存在，请先 npm run db:seed`);
  }
  const startCount = theme.favorites;

  // 限流用独立的 x-forwarded-for，避免污染 e2e-admin 用的 "local" 键
  const ip = `203.0.113.${(stamp % 200) + 10}`;
  const ipHeaders = { "x-forwarded-for": ip };

  // ── 1. 注册 ──
  const email = `e2e+${stamp}@example.com`;
  const nextPath = "/typeset/vermilion-seal?local=0123456789abcdef0123456789abcdef";
  const register = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email, name: "E2E 用户", password, next: nextPath }),
  });
  const registered = await json(register);
  check("注册 201", register.status === 201, { status: register.status, body: registered });
  check("注册后未建立会话", !cookieValue(register, "inkset_session"), cookieFrom(register));
  check("返回调试验证链接", typeof registered.devVerifyUrl === "string", registered);
  check(
    "验证链接带回程参数",
    new URL(registered.devVerifyUrl).searchParams.get("next") === nextPath,
    registered.devVerifyUrl,
  );

  const userRow = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, emailVerifiedAt: true },
  });
  check("DB 中存在该用户", Boolean(userRow?.id));
  check("密码以 scrypt$ 开头", Boolean(userRow?.passwordHash?.startsWith("scrypt$")));
  check("密码不是明文", userRow?.passwordHash !== password);
  check("注册后未验证", userRow?.emailVerifiedAt === null);

  const tokenRow = userRow
    ? await prisma.authToken.findFirst({
        where: { userId: userRow.id, purpose: "verify_email" },
        select: { tokenHash: true },
      })
    : null;
  check("存在验证令牌记录", Boolean(tokenRow?.tokenHash));
  check("令牌以 sha256 摘要存储（64 hex）", /^[0-9a-f]{64}$/.test(tokenRow?.tokenHash ?? ""));

  // ── 2. 重复注册 / 非法输入 ──
  const duplicate = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email, name: "重复", password }),
  });
  check("重复注册 409", duplicate.status === 409, duplicate.status);

  const shortPassword = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email: `short+${stamp}@example.com`, name: "短密码", password: "123" }),
  });
  const shortBody = await json(shortPassword);
  check("短密码 400 且带 details", shortPassword.status === 400 && Boolean(shortBody.details), shortBody);

  // ── 3. 未验证时登录被拒 ──
  const unverifiedLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email, password }),
  });
  const unverifiedBody = await json(unverifiedLogin);
  check("未验证登录 403", unverifiedLogin.status === 403, unverifiedLogin.status);
  check("返回 email_unverified 标记", unverifiedBody.code === "email_unverified", unverifiedBody);

  // ── 4. 验证邮箱 ──
  const verifyToken = new URL(registered.devVerifyUrl).searchParams.get("token") ?? "";
  const verify = await fetch(`${BASE}/api/auth/verify-email`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ token: verifyToken }),
  });
  check("验证邮箱 200", verify.status === 200, verify.status);

  const replay = await fetch(`${BASE}/api/auth/verify-email`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ token: verifyToken }),
  });
  check("验证令牌重放被拒 400", replay.status === 400, replay.status);

  const verifiedRow = await prisma.user.findUnique({
    where: { email },
    select: { emailVerifiedAt: true },
  });
  check("emailVerifiedAt 已写入", verifiedRow?.emailVerifiedAt !== null);

  // ── 5. 游客收藏 ──
  const guestPut = await fetch(`${BASE}/api/favorites/${themeSlug}`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...ipHeaders },
  });
  const guestBody = await json(guestPut);
  const guestCookie = cookieValue(guestPut, "inkset_guest");
  check("游客收藏 200", guestPut.status === 200, guestPut.status);
  check("签发游客 cookie", Boolean(guestCookie), cookieFrom(guestPut));
  check("计数 +1", guestBody.count === startCount + 1, guestBody);

  const guestAgain = await fetch(`${BASE}/api/favorites/${themeSlug}`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: `inkset_guest=${guestCookie}` },
  });
  const guestAgainBody = await json(guestAgain);
  check("游客重复收藏幂等", guestAgainBody.count === startCount + 1, guestAgainBody);
  check("created=false", guestAgainBody.created === false, guestAgainBody);

  const guestRows = await prisma.favorite.count({ where: { guestId: guestCookie } });
  check("游客只有一行收藏记录", guestRows === 1, guestRows);

  // ── 6. 登录并合并 ──
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `inkset_guest=${guestCookie}`,
      ...ipHeaders,
    },
    body: JSON.stringify({ email, password }),
  });
  const loginBody = await json(login);
  const sessionCookie = cookieValue(login, "inkset_session");
  check("登录 200", login.status === 200, { status: login.status, body: loginBody });
  check("登录返回会话 cookie", Boolean(sessionCookie));
  check("合并了 1 条收藏", loginBody.mergedFavorites === 1, loginBody);
  check("清除了游客 cookie", cookieValue(login, "inkset_guest") === null, cookieFrom(login));

  const remainingGuest = await prisma.favorite.count({ where: { guestId: guestCookie } });
  check("游客收藏已清空", remainingGuest === 0, remainingGuest);

  const afterMerge = await prisma.theme.findUnique({
    where: { id: theme.id },
    select: { favorites: true },
  });
  check("合并后计数不变（改归属）", afterMerge?.favorites === startCount + 1, afterMerge);

  const sessionHeaders = {
    cookie: `inkset_session=${sessionCookie}`,
    "content-type": "application/json",
  };

  // ── 7. 会话读取 ──
  const me = await fetch(`${BASE}/api/auth/session`, { headers: sessionHeaders });
  const meBody = await json(me);
  check("会话返回当前用户", meBody.user?.email === email, meBody);

  const tampered = await fetch(`${BASE}/api/auth/session`, {
    headers: { cookie: `inkset_session=${"a".repeat(43)}` },
  });
  const tamperedBody = await json(tampered);
  check("伪造 cookie 拿到 null", tamperedBody.user === null, tamperedBody);

  // ── 8. 登录后收藏 / 取消 ──
  await fetch(`${BASE}/api/favorites/${themeSlug}`, {
    method: "PUT",
    headers: sessionHeaders,
  });

  const unfavorite = await fetch(`${BASE}/api/favorites/${themeSlug}`, {
    method: "DELETE",
    headers: sessionHeaders,
  });
  const unfavoriteBody = await json(unfavorite);
  check("取消收藏 200", unfavorite.status === 200, unfavorite.status);
  check("计数回到起点", unfavoriteBody.count === startCount, unfavoriteBody);

  const unfavoriteAgain = await fetch(`${BASE}/api/favorites/${themeSlug}`, {
    method: "DELETE",
    headers: sessionHeaders,
  });
  const unfavoriteAgainBody = await json(unfavoriteAgain);
  check("重复取消幂等", unfavoriteAgainBody.count === startCount, unfavoriteAgainBody);
  check("removed=false", unfavoriteAgainBody.removed === false, unfavoriteAgainBody);

  // ── 9. 找回密码 ──
  const forgotExisting = await fetch(`${BASE}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email, next: nextPath }),
  });
  const forgotBody = await json(forgotExisting);
  check("找回密码 200", forgotExisting.status === 200, forgotExisting.status);
  check("返回调试重置链接", typeof forgotBody.devResetUrl === "string", forgotBody);
  check(
    "重置链接带回程参数",
    new URL(forgotBody.devResetUrl).searchParams.get("next") === nextPath,
    forgotBody.devResetUrl,
  );

  const forgotMissing = await fetch(`${BASE}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email: `nobody+${stamp}@example.com` }),
  });
  const forgotMissingBody = await json(forgotMissing);
  check("不存在的邮箱同样 200", forgotMissing.status === 200, forgotMissing.status);
  check(
    "两种响应体一致（不含 devResetUrl）",
    forgotMissingBody.ok === true && forgotMissingBody.devResetUrl === undefined,
    forgotMissingBody,
  );

  const resetToken = new URL(forgotBody.devResetUrl).searchParams.get("token") ?? "";
  const reset = await fetch(`${BASE}/api/auth/reset-password`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ token: resetToken, password: newPassword }),
  });
  const newSession = cookieValue(reset, "inkset_session");
  check("重置密码 200", reset.status === 200, reset.status);
  check("重置后自动登录", Boolean(newSession), cookieFrom(reset));

  const oldSession = await fetch(`${BASE}/api/auth/session`, { headers: sessionHeaders });
  const oldSessionBody = await json(oldSession);
  check("旧会话被吊销", oldSessionBody.user === null, oldSessionBody);

  const oldPasswordLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email, password }),
  });
  check("旧密码登录失败 401", oldPasswordLogin.status === 401, oldPasswordLogin.status);

  const newPasswordLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", ...ipHeaders },
    body: JSON.stringify({ email, password: newPassword }),
  });
  check("新密码登录 200", newPasswordLogin.status === 200, newPasswordLogin.status);

  const activeSession = cookieValue(newPasswordLogin, "inkset_session");
  const activeHeaders = {
    cookie: `inkset_session=${activeSession}`,
    "content-type": "application/json",
  };

  // ── 10. 改密吊销其它会话 ──
  await fetch(`${BASE}/api/auth/change-password`, {
    method: "POST",
    headers: activeHeaders,
    body: JSON.stringify({ currentPassword: newPassword, newPassword: "e2e-password-final-1" }),
  });

  const kept = await fetch(`${BASE}/api/auth/session`, { headers: activeHeaders });
  const keptBody = await json(kept);
  check("改密后当前会话保留", keptBody.user?.email === email, keptBody);

  const resetSessionCheck = await fetch(`${BASE}/api/auth/session`, {
    headers: {
      cookie: `inkset_session=${newSession}`,
      "content-type": "application/json",
    },
  });
  const resetSessionBody = await json(resetSessionCheck);
  check("改密后被重置的会话失效", resetSessionBody.user === null, resetSessionBody);

  // ── 11. 普通用户访问后台被拒 ──
  const forbidden = await fetch(`${BASE}/api/admin/verify`, { headers: activeHeaders });
  check("普通用户访问后台 403", forbidden.status === 403, forbidden.status);

  // ── 12. CSRF ──
  const csrf = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://evil.example",
    },
    body: JSON.stringify({ email, password: "e2e-password-final-1" }),
  });
  check("跨站 Origin 被拒 403", csrf.status === 403, csrf.status);

  // 后台写接口同样要有同源校验（纵深防御，不只是 auth 路由）
  await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: process.env.ADMIN_EMAIL ?? "admin@inkset.local",
      password: process.env.ADMIN_PASSWORD ?? "",
    }),
  }).then(async (response) => {
    const adminCookie = cookieValue(response, "inkset_session");
    if (!adminCookie) return;

    const adminCsrf = await fetch(`${BASE}/api/admin/validate`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `inkset_session=${adminCookie}`,
        origin: "https://evil.example",
      },
      body: JSON.stringify({ slug: "csrf-probe" }),
    });
    check("后台写接口跨站被拒 403", adminCsrf.status === 403, adminCsrf.status);

    const adminForm = await fetch(`${BASE}/api/admin/validate`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: `inkset_session=${adminCookie}`,
      },
      body: "slug=csrf-probe",
    });
    check("后台写接口要求 JSON 415", adminForm.status === 415, adminForm.status);
  });

  // ── 清理 ──
  await prisma.user.deleteMany({ where: { email } });
  await prisma.theme.update({
    where: { id: theme.id },
    data: { favorites: startCount },
  });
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
