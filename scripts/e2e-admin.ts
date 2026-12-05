import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { seedThemes } from "../src/lib/themes";

async function main() {
  const env = Object.fromEntries(
    readFileSync(".env", "utf8")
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

  const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
  const token = env.ADMIN_TOKEN;
  const headers = {
    "x-admin-token": token,
    "content-type": "application/json",
  };

  const baseTheme = JSON.parse(JSON.stringify(seedThemes[0]));
  const slug = `e2e-${Date.now()}`;
  const payload = {
    ...baseTheme,
    slug,
    name: "E2E 测试主题",
    status: "draft",
  };

  const verify = await fetch(`${BASE}/api/admin/verify`, { headers });
  console.log("verify:", verify.status);

  const create = await fetch(`${BASE}/api/admin/themes`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const created = await create.json();
  console.log("create:", create.status, created.theme?.id ?? created);

  const id = created.theme?.id;
  if (!id) process.exit(1);

  const update = await fetch(`${BASE}/api/admin/themes/${id}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      ...payload,
      description: "updated by e2e",
      version: "1.0.1",
      status: "draft",
    }),
  });
  console.log("update:", update.status, (await update.json()).theme?.version);

  const publish = await fetch(`${BASE}/api/admin/themes/${id}/publish`, {
    method: "POST",
    headers,
  });
  console.log("publish:", publish.status, (await publish.json()).theme?.status);

  const publicGet = await fetch(`${BASE}/api/themes/${slug}`);
  console.log("public detail:", publicGet.status);

  const download = await fetch(`${BASE}/api/themes/${slug}/download`, {
    method: "POST",
  });
  console.log(
    "download:",
    download.status,
    download.headers.get("content-disposition"),
  );

  const render = await fetch(`${BASE}/api/render`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      markdown: "# hello\n\n**world**",
      tokens: seedThemes[0].tokens,
      breaks: true,
    }),
  });
  console.log("render:", render.status, (await render.json()).html?.length);

  const bad = JSON.parse(JSON.stringify(payload));
  bad.tokens.page.background = "url(javascript:alert(1))";
  const invalid = await fetch(`${BASE}/api/admin/validate`, {
    method: "POST",
    headers,
    body: JSON.stringify(bad),
  });
  const invalidBody = await invalid.json();
  console.log("invalid rejected:", invalid.status, invalidBody.ok === false);

  const prisma = new PrismaClient();
  await prisma.theme.delete({ where: { id } });
  await prisma.$disconnect();
  console.log("cleanup done");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
