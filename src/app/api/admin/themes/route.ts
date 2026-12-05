import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { adminGuard } from "@/lib/admin";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const guard = adminGuard(req);
  if (guard) return guard;

  const themes = await prisma.theme.findMany({
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
  });

  return NextResponse.json({ themes });
}

export async function POST(req: Request) {
  const guard = adminGuard(req);
  if (guard) return guard;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const { status: rawStatus, ...payload } = bodyResult.value;
  const parsed = themeInputSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "主题数据不合法", details: formatZodError(parsed.error) },
      { status: 400 },
    );
  }

  const admin = await prisma.user.findFirst({ where: { role: "admin" } });
  if (!admin) {
    return NextResponse.json(
      { error: "数据库里没有 admin 用户，请先运行 npm run db:seed" },
      { status: 500 },
    );
  }

  const status = rawStatus === "published" ? "published" : "draft";
  const theme = parsed.data;

  try {
    const created = await prisma.theme.create({
      data: {
        slug: theme.slug,
        name: theme.name,
        description: theme.description,
        ownerId: admin.id,
        ownerType: "official",
        status,
        platform: theme.platform,
        category: theme.category,
        tags: theme.tags,
        license: theme.license,
        price: theme.price,
        currency: theme.currency,
        version: theme.version,
        schemaVersion: theme.schemaVersion,
        tokens: theme.tokens as Prisma.InputJsonValue,
      },
    });

    if (status === "published") {
      await prisma.themeVersion.create({
        data: {
          themeId: created.id,
          version: created.version,
          tokens: created.tokens as Prisma.InputJsonValue,
          changelog: "Initial release",
        },
      });
    }

    return NextResponse.json({ theme: created }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json({ error: "这个 slug 已经被占用了" }, { status: 409 });
    }
    throw error;
  }
}
