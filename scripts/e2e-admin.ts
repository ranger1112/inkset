import { PrismaClient } from "@prisma/client";
import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@inkset.local";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";

if (!ADMIN_PASSWORD) {
  console.error("缺少 ADMIN_PASSWORD 环境变量（可来自 .env 或 CI secrets）");
  process.exit(1);
}

let cookie = "";
const headers = () => ({
  cookie,
  "content-type": "application/json",
});

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` → ${JSON.stringify(detail)}`}`);
  if (!ok) failures += 1;
}

async function main() {
  // 0. 登录拿会话 cookie（后台已换成角色登录，不再用共享 token）
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const loginBody = await login.json().catch(() => ({}));
  check("管理员登录 200", login.status === 200, { status: login.status, body: loginBody });

  cookie = (login.headers.getSetCookie?.() ?? [])
    .map((item) => item.split(";")[0])
    .join("; ");
  check("登录返回会话 cookie", cookie.includes("inkset_session"), cookie);

  const baseTheme = JSON.parse(JSON.stringify(seedThemes[0]));
  const slug = `e2e-${Date.now()}`;
  const payload = {
    ...baseTheme,
    slug,
    name: "E2E 测试主题",
    status: "draft",
  };

  // 1. 鉴权
  const verify = await fetch(`${BASE}/api/admin/verify`, { headers: headers() });
  check("管理员鉴权", verify.status === 200, verify.status);

  const noCookie = await fetch(`${BASE}/api/admin/verify`);
  check("无会话被拒 401", noCookie.status === 401, noCookie.status);

  const badLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: "definitely-wrong" }),
  });
  check("错误密码被拒 401", badLogin.status === 401, badLogin.status);

  // 2. 创建草稿
  const create = await fetch(`${BASE}/api/admin/themes`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  const created = await create.json();
  check("创建草稿 201", create.status === 201, create.status);
  const id = created.theme?.id;
  check("返回主题 id", typeof id === "string" && id.length > 0, created);
  if (!id) return;

  // 3. 更新草稿
  const update = await fetch(`${BASE}/api/admin/themes/${id}`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({
      ...payload,
      description: "updated by e2e",
      version: "1.0.1",
      status: "draft",
    }),
  });
  const updated = await update.json();
  check("更新草稿 200", update.status === 200, update.status);
  check("版本号已更新", updated.theme?.version === "1.0.1", updated.theme?.version);

  // 4. 发布 + 版本历史
  const publish = await fetch(`${BASE}/api/admin/themes/${id}/publish`, {
    method: "POST",
    headers: headers(),
  });
  const published = await publish.json();
  check("发布 200", publish.status === 200, publish.status);
  check("状态为 published", published.theme?.status === "published", published.theme?.status);
  check("首次发布写入版本记录", published.createdVersion === true, published);

  const republish = await fetch(`${BASE}/api/admin/themes/${id}/publish`, {
    method: "POST",
    headers: headers(),
  });
  const republished = await republish.json();
  check("同版本重复发布幂等", republish.status === 200 && republished.createdVersion === false, republished);

  // 4.1 下架再重新发布：无 body 的写接口也要能过 Content-Type 检查
  const unpublish = await fetch(`${BASE}/api/admin/themes/${id}/unpublish`, {
    method: "POST",
    headers: headers(),
  });
  const unpublished = await unpublish.json();
  check("下架 200", unpublish.status === 200, { status: unpublish.status, body: unpublished });
  // 撤回是 published → draft，不是 taken_down
  check("状态回到 draft", unpublished.theme?.status === "draft", unpublished.theme?.status);

  const publishAgain = await fetch(`${BASE}/api/admin/themes/${id}/publish`, {
    method: "POST",
    headers: headers(),
  });
  check("重新发布 200", publishAgain.status === 200, publishAgain.status);

  // 5. 公开接口
  const list = await fetch(`${BASE}/api/themes?pageSize=5`);
  const listed = await list.json();
  check("公开列表 200", list.status === 200, list.status);
  check("列表返回分页结构", typeof listed.total === "number" && Array.isArray(listed.themes), listed);

  const publicGet = await fetch(`${BASE}/api/themes/${slug}`);
  check("公开详情 200", publicGet.status === 200, publicGet.status);

  const download = await fetch(`${BASE}/api/themes/${slug}/download`, { method: "POST" });
  check("下载 200", download.status === 200, download.status);
  check(
    "下载带附件头",
    (download.headers.get("content-disposition") ?? "").includes(slug),
    download.headers.get("content-disposition"),
  );
  const downloaded = await download.json();
  check("下载内容能通过协议校验", themeInputSchema.safeParse(downloaded).success);

  // 7. 渲染
  const render = await fetch(`${BASE}/api/render`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      markdown: "# hello\n\n**world**",
      tokens: seedThemes[0].tokens,
      breaks: true,
    }),
  });
  const rendered = await render.json();
  check("渲染 200", render.status === 200, render.status);
  check("渲染输出非空", typeof rendered.html === "string" && rendered.html.length > 0, rendered);

  // 8. 非法 tokens 被拒
  const bad = JSON.parse(JSON.stringify(payload));
  bad.tokens.page.background = "url(javascript:alert(1))";
  const invalid = await fetch(`${BASE}/api/admin/validate`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(bad),
  });
  const invalidBody = await invalid.json();
  check("危险 tokens 被拒", invalidBody.ok === false, invalidBody);

  // 9. 导入接口的 SSRF 防护
  const ssrf = await fetch(`${BASE}/api/admin/import-article`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ url: "http://127.0.0.1:5432/" }),
  });
  check("非微信域名被拒 400", ssrf.status === 400, ssrf.status);

  // 10. 同版本改内容应被拒（放在最后：被拒后主题状态不变，不影响前面的公开接口断言）
  const conflict = await fetch(`${BASE}/api/admin/themes/${id}`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({
      ...payload,
      version: "1.0.1",
      description: "改内容但不升版本",
      tokens: {
        ...payload.tokens,
        page: { ...payload.tokens.page, background: "#000000" },
      },
    }),
  });
  const conflictBody = await conflict.json();
  check("同版本改内容被拒 409", conflict.status === 409, conflict.status);
  check(
    "被拒后主题仍是发布态",
    conflictBody.theme === undefined,
    conflictBody.theme?.status ?? "no body",
  );

  // 清理
  const prisma = new PrismaClient();
  await prisma.theme.delete({ where: { id } });
  await prisma.$disconnect();
  console.log("cleanup done");
}

main()
  .catch((error) => {
    console.error(error);
    failures += 1;
  })
  .finally(() => {
    if (failures > 0) {
      console.error(`${failures} 项失败`);
      process.exit(1);
    }
    console.log("全部通过");
  });
