import { PrismaClient } from "@prisma/client";

/**
 * 文章草稿的端到端测试。
 *
 * 覆盖：鉴权、创建、列表、更新、归属隔离、体积上限、
 * 数量上限、删除。需要 dev/生产服务在 E2E_BASE_URL 上运行。
 */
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
  const stamp = Date.now();
  const password = "e2e-drafts-pass-1";
  const ownerEmail = `draft-owner+${stamp}@example.com`;
  const otherEmail = `draft-other+${stamp}@example.com`;

  const ownerCookie = await registerAndLogin(ownerEmail, "草稿作者", password);
  check("作者登录成功", Boolean(ownerCookie));

  const otherCookie = await registerAndLogin(otherEmail, "旁人", password);
  check("旁人登录成功", Boolean(otherCookie));

  const auth = {
    cookie: `inkset_session=${ownerCookie}`,
    "content-type": "application/json",
  };

  // ── 1. 未登录被拒 ──
  const anon = await fetch(`${BASE}/api/drafts`);
  check("未登录查草稿 401", anon.status === 401, anon.status);

  const anonCreate = await fetch(`${BASE}/api/drafts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ markdown: "x", themeSlug: "paper-minimal" }),
  });
  check("未登录建草稿 401", anonCreate.status === 401, anonCreate.status);

  // ── 2. 创建 ──
  const create = await fetch(`${BASE}/api/drafts`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      markdown: "# 我的第一篇草稿\n\n这是正文。",
      themeSlug: "paper-minimal",
    }),
  });
  const created = await json(create);
  check("创建草稿 201", create.status === 201, create.status);
  const draftId = created.id as string | undefined;
  check("返回草稿 id", typeof draftId === "string" && draftId.length > 0, created);
  if (!draftId) return;

  // ── 3. 列表 ──
  const list = await fetch(`${BASE}/api/drafts`, { headers: { cookie: auth.cookie } });
  const listed = await json(list);
  check("列表 200", list.status === 200, list.status);
  const item = (listed.drafts ?? []).find(
    (row: { id: string }) => row.id === draftId,
  );
  check("列表包含该草稿", Boolean(item), listed.drafts);
  check(
    "列表摘要去掉了 Markdown 标记",
    typeof item?.excerpt === "string" && !item.excerpt.includes("#"),
    item?.excerpt,
  );
  check("列表带字符数", typeof item?.chars === "number" && item.chars > 0, item?.chars);

  // ── 4. 读取详情 ──
  const detail = await fetch(`${BASE}/api/drafts/${draftId}`, {
    headers: { cookie: auth.cookie },
  });
  const detailBody = await json(detail);
  check("详情 200", detail.status === 200, detail.status);
  check(
    "详情内容一致",
    detailBody.draft?.markdown === "# 我的第一篇草稿\n\n这是正文。",
    detailBody.draft?.markdown,
  );

  // ── 5. 归属隔离 ──
  const stolen = await fetch(`${BASE}/api/drafts/${draftId}`, {
    headers: { cookie: `inkset_session=${otherCookie}` },
  });
  check("旁人读取 404", stolen.status === 404, stolen.status);

  const stolenPatch = await fetch(`${BASE}/api/drafts/${draftId}`, {
    method: "PATCH",
    headers: { cookie: `inkset_session=${otherCookie}`, "content-type": "application/json" },
    body: JSON.stringify({ markdown: "被别人改了" }),
  });
  check("旁人修改 404", stolenPatch.status === 404, stolenPatch.status);

  const stolenDelete = await fetch(`${BASE}/api/drafts/${draftId}`, {
    method: "DELETE",
    headers: { cookie: `inkset_session=${otherCookie}` },
  });
  check("旁人删除 404", stolenDelete.status === 404, stolenDelete.status);

  // ── 6. 更新（含切换主题） ──
  const patch = await fetch(`${BASE}/api/drafts/${draftId}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({
      markdown: "改过的内容",
      themeSlug: "tech-blue",
    }),
  });
  check("更新 200", patch.status === 200, patch.status);

  const afterPatch = await fetch(`${BASE}/api/drafts/${draftId}`, {
    headers: { cookie: auth.cookie },
  });
  const afterBody = await json(afterPatch);
  check("更新后内容生效", afterBody.draft?.markdown === "改过的内容", afterBody.draft?.markdown);
  check("更新后主题生效", afterBody.draft?.themeSlug === "tech-blue", afterBody.draft?.themeSlug);

  // ── 7. 体积上限 ──
  const tooBig = await fetch(`${BASE}/api/drafts`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      markdown: "字".repeat(200_001),
      themeSlug: "paper-minimal",
    }),
  });
  check("超长草稿被拒 400", tooBig.status === 400, tooBig.status);

  // ── 8. 数量上限（直接造 49 条以外的数据，避免发 50 个请求） ──
  const owner = await prisma.user.findUnique({
    where: { email: ownerEmail },
    select: { id: true },
  });
  if (owner) {
    await prisma.articleDraft.createMany({
      data: Array.from({ length: 49 }, (_, index) => ({
        userId: owner.id,
        themeSlug: "paper-minimal",
        markdown: `批量草稿 ${index}`,
      })),
    });

    const overLimit = await fetch(`${BASE}/api/drafts`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ markdown: "第 51 篇", themeSlug: "paper-minimal" }),
    });
    check("超出数量上限 409", overLimit.status === 409, overLimit.status);
  }

  // ── 9. 删除 ──
  const removed = await fetch(`${BASE}/api/drafts/${draftId}`, {
    method: "DELETE",
    headers: { cookie: auth.cookie },
  });
  check("删除 200", removed.status === 200, removed.status);

  const afterDelete = await fetch(`${BASE}/api/drafts/${draftId}`, {
    headers: { cookie: auth.cookie },
  });
  check("删除后读取 404", afterDelete.status === 404, afterDelete.status);

  // ── 清理 ──
  await prisma.articleDraft.deleteMany({
    where: { user: { email: { in: [ownerEmail, otherEmail] } } },
  });
  await prisma.user.deleteMany({
    where: { email: { in: [ownerEmail, otherEmail] } },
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
