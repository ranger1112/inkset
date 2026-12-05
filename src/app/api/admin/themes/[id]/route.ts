import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { adminGuard } from "@/lib/admin";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = adminGuard(req);
  if (guard) return guard;

  const { id } = await params;
  const theme = await prisma.theme.findUnique({ where: { id } });
  if (!theme) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }
  return NextResponse.json({ theme });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = adminGuard(req);
  if (guard) return guard;

  const { id } = await params;
  const existing = await prisma.theme.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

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

  const theme = parsed.data;
  const status =
    rawStatus === "published" || rawStatus === "draft"
      ? rawStatus
      : existing.status;

  try {
    const updated = await prisma.theme.update({
      where: { id },
      data: {
        slug: theme.slug,
        name: theme.name,
        description: theme.description,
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
      await prisma.themeVersion.upsert({
        where: {
          themeId_version: { themeId: updated.id, version: updated.version },
        },
        update: { tokens: updated.tokens as Prisma.InputJsonValue },
        create: {
          themeId: updated.id,
          version: updated.version,
          tokens: updated.tokens as Prisma.InputJsonValue,
          changelog: "Published from admin",
        },
      });
    }

    return NextResponse.json({ theme: updated });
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
