import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import { createOpaqueToken, sha256 } from "../src/lib/auth/tokens";
import { seedThemes } from "../src/lib/themes";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@inkset.local";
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
  const value = pair.slice(name.length + 1);
  return value || null;
}

async function json(response: Response) {
  return response.json().catch(() => ({}));
}

async function registerAndLogin(email: string, name: string, password: string) {
  const register = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, name, password }),
  });
  const registered = await json(register);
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
  return cookieValue(login, "inkset_session");
}

async function main() {
  if (!ADMIN_PASSWORD) {
    throw new Error("缺少 ADMIN_PASSWORD");
  }

  const stamp = Date.now();
  const password = "e2e-workspace-pass-1";
  const creatorEmail = `creator+${stamp}@example.com`;
  const slug = `e2e-ws-${stamp}`;

  const creatorCookie = await registerAndLogin(creatorEmail, "投稿人", password);
  check("创作者登录成功", Boolean(creatorCookie));

  const auth = {
    cookie: `inkset_session=${creatorCookie}`,
    "content-type": "application/json",
  };

  const payload = {
    ...JSON.parse(JSON.stringify(seedThemes[0])),
    slug,
    name: "E2E 投稿主题",
    description: "投稿流程测试",
  };

  // ── 1. 新建草稿 ──
  const create = await fetch(`${BASE}/api/workspace/themes`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify(payload),
  });
  const created = await json(create);
  check("创建草稿 201", create.status === 201, { status: create.status, body: created });
  const themeId = created.theme?.id as string;
  check("状态为 draft", created.theme?.status === "draft", created.theme?.status);

  const creator = await prisma.user.findUnique({
    where: { email: creatorEmail },
    select: { role: true },
  });
  check("用户升级为 creator", creator?.role === "creator", creator?.role);

  // ── 2. 匿名不能投稿 ──
  const anonymous = await fetch(`${BASE}/api/workspace/themes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...payload, slug: `${slug}-anon` }),
  });
  check("匿名投稿 401", anonymous.status === 401, anonymous.status);

  // ── 3. 他人不能读写 ──
  const otherEmail = `ws-other+${stamp}@example.com`;
  const otherCookie = await registerAndLogin(otherEmail, "旁人", password);
  const otherAuth = {
    cookie: `inkset_session=${otherCookie}`,
    "content-type": "application/json",
  };

  const stolen = await fetch(`${BASE}/api/workspace/themes/${themeId}`, {
    headers: otherAuth,
  });
  check("他人读取 404", stolen.status === 404, stolen.status);

  const stolenSubmit = await fetch(`${BASE}/api/workspace/themes/${themeId}/submit`, {
    method: "POST",
    headers: otherAuth,
  });
  check("他人提交 404", stolenSubmit.status === 404, stolenSubmit.status);

  // ── 4. 草稿 → 待审 ──
  const submit = await fetch(`${BASE}/api/workspace/themes/${themeId}/submit`, {
    method: "POST",
    headers: auth,
  });
  const submitted = await json(submit);
  check("提交审核 200", submit.status === 200, submit.status);
  check("状态变 pending", submitted.theme?.status === "pending", submitted.theme?.status);

  // ── 5. 待审时不能编辑 ──
  const editWhilePending = await fetch(`${BASE}/api/workspace/themes/${themeId}`, {
    method: "PUT",
    headers: auth,
    body: JSON.stringify({ ...payload, description: "偷偷改" }),
  });
  check("待审时编辑 409", editWhilePending.status === 409, editWhilePending.status);

  // ── 6. 审核队列能看到 ──
  const adminLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminCookie = cookieValue(adminLogin, "inkset_session");
  const adminAuth = {
    cookie: `inkset_session=${adminCookie}`,
    "content-type": "application/json",
  };

  const adminList = await fetch(`${BASE}/api/admin/themes`, { headers: adminAuth });
  const adminListBody = await json(adminList);
  const found = Array.isArray(adminListBody.themes)
    ? adminListBody.themes.find((item: { id: string }) => item.id === themeId)
    : null;
  check("管理员能看到待审主题", found?.status === "pending", found?.status);

  // ── 7. 普通用户不能审核 ──
  const creatorApprove = await fetch(`${BASE}/api/admin/themes/${themeId}/approve`, {
    method: "POST",
    headers: auth,
  });
  check("创作者审核 403", creatorApprove.status === 403, creatorApprove.status);

  // ── 8. 驳回必须填理由 ──
  const rejectNoNote = await fetch(`${BASE}/api/admin/themes/${themeId}/reject`, {
    method: "POST",
    headers: adminAuth,
    body: JSON.stringify({}),
  });
  check("空理由驳回 400", rejectNoNote.status === 400, rejectNoNote.status);

  // ── 9. 驳回带理由 ──
  const reject = await fetch(`${BASE}/api/admin/themes/${themeId}/reject`, {
    method: "POST",
    headers: adminAuth,
    body: JSON.stringify({ note: "标题层级不清晰" }),
  });
  const rejected = await json(reject);
  check("驳回 200", reject.status === 200, reject.status);
  check("状态变 rejected", rejected.theme?.status === "rejected", rejected.theme?.status);

  const rejectedRow = await prisma.theme.findUnique({
    where: { id: themeId },
    select: { reviewNote: true },
  });
  check("理由已写入", rejectedRow?.reviewNote === "标题层级不清晰", rejectedRow?.reviewNote);

  // ── 10. 驳回后改回草稿并重新提交 ──
  const resubmit = await fetch(`${BASE}/api/workspace/themes/${themeId}/submit`, {
    method: "POST",
    headers: auth,
  });
  const resubmitted = await json(resubmit);
  check("驳回后可重新提交", resubmit.status === 200 && resubmitted.theme?.status === "pending", resubmitted);

  // ── 11. 通过并发布 ──
  const approve = await fetch(`${BASE}/api/admin/themes/${themeId}/approve`, {
    method: "POST",
    headers: adminAuth,
  });
  const approved = await json(approve);
  check("通过 200", approve.status === 200, approve.status);
  check("状态变 published", approved.theme?.status === "published", approved.theme?.status);
  check("驳回理由已清空", approved.theme?.reviewNote === null, approved.theme?.reviewNote);

  // ── 12. 公开可见 ──
  const publicGet = await fetch(`${BASE}/api/themes/${slug}`);
  check("画廊可见 200", publicGet.status === 200, publicGet.status);

  const versionRow = await prisma.themeVersion.findFirst({
    where: { themeId },
    select: { id: true },
  });
  check("写入版本记录", Boolean(versionRow?.id));

  // ── 13. 已发布不能再次提交 ──
  const submitPublished = await fetch(`${BASE}/api/workspace/themes/${themeId}/submit`, {
    method: "POST",
    headers: auth,
  });
  check("已发布再提交 409", submitPublished.status === 409, submitPublished.status);

  // ── 14. 撤回 ──
  // 先造一个 pending 的：直接改库更省事，不污染状态机断言
  await prisma.theme.update({ where: { id: themeId }, data: { status: "pending" } });
  const withdraw = await fetch(`${BASE}/api/workspace/themes/${themeId}/withdraw`, {
    method: "POST",
    headers: auth,
  });
  const withdrawn = await json(withdraw);
  check("撤回 200", withdraw.status === 200, withdraw.status);
  check("撤回后变 draft", withdrawn.theme?.status === "draft", withdrawn.theme?.status);

  // ── 15. 未验证邮箱：可以建草稿，但不能提交审核 ──
  // 创建草稿的门槛已放开，验证门槛移到「提交审核」
  const unverifiedEmail = `unverified+${stamp}@example.com`;
  const unverified = await prisma.user.create({
    data: {
      email: unverifiedEmail,
      name: "未验证用户",
      passwordHash: await hashPassword("e2e-unverified-pass-1"),
    },
    select: { id: true },
  });

  // 未验证不能登录（既有规则），直接造会话测试后续链路
  const unverifiedToken = createOpaqueToken();
  await prisma.session.create({
    data: {
      tokenHash: sha256(unverifiedToken),
      userId: unverified.id,
      expiresAt: new Date(Date.now() + 3600_000),
    },
  });
  const unverifiedAuth = {
    cookie: `inkset_session=${unverifiedToken}`,
    "content-type": "application/json",
  };

  const unverifiedSlug = `e2e-unverified-${stamp}`;
  const unverifiedDraft = await fetch(`${BASE}/api/workspace/themes`, {
    method: "POST",
    headers: unverifiedAuth,
    body: JSON.stringify({
      ...JSON.parse(JSON.stringify(seedThemes[0])),
      slug: unverifiedSlug,
      name: "未验证用户的草稿",
    }),
  });
  const unverifiedDraftBody = await json(unverifiedDraft);
  check("未验证用户可创建草稿", unverifiedDraft.status === 201, unverifiedDraft.status);

  const unverifiedThemeId = unverifiedDraftBody.theme?.id;
  if (unverifiedThemeId) {
    const unverifiedSubmit = await fetch(
      `${BASE}/api/workspace/themes/${unverifiedThemeId}/submit`,
      { method: "POST", headers: unverifiedAuth },
    );
    const unverifiedSubmitBody = await json(unverifiedSubmit);
    check("未验证用户提交审核被 403", unverifiedSubmit.status === 403, unverifiedSubmit.status);
    check(
      "错误信息指向邮箱验证",
      typeof unverifiedSubmitBody.error === "string" &&
        unverifiedSubmitBody.error.includes("验证邮箱"),
      unverifiedSubmitBody.error,
    );
  }

  // ── 清理 ──
  await prisma.theme.deleteMany({ where: { slug: { startsWith: `e2e-ws-${stamp}` } } });
  await prisma.theme.deleteMany({ where: { slug: unverifiedSlug } });
  await prisma.user.deleteMany({
    where: { email: { in: [creatorEmail, otherEmail, unverifiedEmail] } },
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
