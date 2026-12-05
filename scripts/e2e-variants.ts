import { PrismaClient } from "@prisma/client";
import { seedThemes } from "../src/lib/themes";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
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
  const value = pair.slice(name.length + 1);
  return value || null;
}

async function json(response: Response) {
  return response.json().catch(() => ({}));
}

async function main() {
  const stamp = Date.now();
  const email = `variants+${stamp}@example.com`;
  const password = "e2e-variant-pass-1";
  const baseSlug = seedThemes[0].slug;
  const tokens = JSON.parse(JSON.stringify(seedThemes[0].tokens));

  // 注册并验证，拿到可登录账号
  const register = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, name: "变体测试", password }),
  });
  const registered = await json(register);
  check("注册 201", register.status === 201, registered);

  const verifyToken = new URL(registered.devVerifyUrl).searchParams.get("token") ?? "";
  await fetch(`${BASE}/api/auth/verify-email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: verifyToken }),
  });

  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const sessionCookie = cookieValue(login, "inkset_session");
  check("登录拿到会话", Boolean(sessionCookie));

  const auth = {
    cookie: `inkset_session=${sessionCookie}`,
    "content-type": "application/json",
  };

  // ── 1. 未登录不能保存 ──
  const anonymous = await fetch(`${BASE}/api/variants`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "匿名", baseSlug, tokens }),
  });
  check("未登录保存 401", anonymous.status === 401, anonymous.status);

  // ── 2. 登录后新建 ──
  const created = await fetch(`${BASE}/api/variants`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ name: "我的纸感", baseSlug, tokens }),
  });
  const createdBody = await json(created);
  check("新建风格 201", created.status === 201, createdBody);
  const variantId = createdBody.id as string;
  check("返回 id", Boolean(variantId), createdBody);

  // ── 3. 列表 ──
  const list = await fetch(`${BASE}/api/variants`, { headers: auth });
  const listBody = await json(list);
  check(
    "列表包含刚建的",
    Array.isArray(listBody.variants) &&
      listBody.variants.some((item: { id: string }) => item.id === variantId),
    listBody,
  );

  // ── 4. 读取单个 ──
  const detail = await fetch(`${BASE}/api/variants/${variantId}`, { headers: auth });
  const detailBody = await json(detail);
  check("读取单个 200", detail.status === 200, detail.status);
  check("tokens 被保留", Boolean(detailBody.variant?.tokens?.page), detailBody);

  // ── 5. 修改 ──
  const patchedTokens = JSON.parse(JSON.stringify(tokens));
  patchedTokens.page.fontSize = "18px";
  const patched = await fetch(`${BASE}/api/variants/${variantId}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ name: "改过名", baseSlug, tokens: patchedTokens }),
  });
  check("修改 200", patched.status === 200, patched.status);

  const afterPatch = await fetch(`${BASE}/api/variants/${variantId}`, { headers: auth });
  const afterPatchBody = await json(afterPatch);
  check("修改后的值已写入", afterPatchBody.variant?.name === "改过名", afterPatchBody.variant?.name);

  // ── 6. 非法 tokens 被拒 ──
  const badTokens = JSON.parse(JSON.stringify(tokens));
  badTokens.page.background = "url(javascript:alert(1))";
  const bad = await fetch(`${BASE}/api/variants/${variantId}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ name: "恶意", baseSlug, tokens: badTokens }),
  });
  const badBody = await json(bad);
  check("非法 tokens 被拒 400", bad.status === 400, { status: bad.status, body: badBody });

  const badColor = JSON.parse(JSON.stringify(tokens));
  badColor.page.color = "red;position:fixed";
  const badColorRes = await fetch(`${BASE}/api/variants`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ name: "注入", baseSlug, tokens: badColor }),
  });
  check("注入式颜色被拒 400", badColorRes.status === 400, badColorRes.status);

  // ── 7. 归属校验：另一个用户拿不到 ──
  const otherEmail = `other+${stamp}@example.com`;
  const otherRegister = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: otherEmail, name: "另一个人", password }),
  });
  const otherRegistered = await json(otherRegister);
  // 未验证邮箱不能登录，先把它验证掉
  const otherToken = new URL(otherRegistered.devVerifyUrl).searchParams.get("token") ?? "";
  await fetch(`${BASE}/api/auth/verify-email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: otherToken }),
  });

  const otherLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: otherEmail, password }),
  });
  const otherCookie = cookieValue(otherLogin, "inkset_session");
  const otherAuth = {
    cookie: `inkset_session=${otherCookie}`,
    "content-type": "application/json",
  };

  const stolenGet = await fetch(`${BASE}/api/variants/${variantId}`, { headers: otherAuth });
  check("他人读取 404", stolenGet.status === 404, stolenGet.status);

  const stolenDelete = await fetch(`${BASE}/api/variants/${variantId}`, {
    method: "DELETE",
    headers: otherAuth,
  });
  check("他人删除 404", stolenDelete.status === 404, stolenDelete.status);

  const stolenPatch = await fetch(`${BASE}/api/variants/${variantId}`, {
    method: "PATCH",
    headers: otherAuth,
    body: JSON.stringify({ name: "劫持", baseSlug, tokens }),
  });
  check("他人修改 404", stolenPatch.status === 404, stolenPatch.status);

  // ── 8. 删除自己的 ──
  const deleted = await fetch(`${BASE}/api/variants/${variantId}`, {
    method: "DELETE",
    headers: auth,
  });
  check("删除 200", deleted.status === 200, deleted.status);

  const gone = await fetch(`${BASE}/api/variants/${variantId}`, { headers: auth });
  check("删除后再读取 404", gone.status === 404, gone.status);

  // ── 9. 页面能打开 ──
  const typesetPage = await fetch(`${BASE}/typeset/${baseSlug}`);
  check("排版页对匿名可访问", typesetPage.status === 200, typesetPage.status);

  const missingTheme = await fetch(`${BASE}/typeset/does-not-exist-${stamp}`);
  check("不存在的主题 404", missingTheme.status === 404, missingTheme.status);

  // ── 清理 ──
  await prisma.user.deleteMany({ where: { email: { in: [email, otherEmail] } } });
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
