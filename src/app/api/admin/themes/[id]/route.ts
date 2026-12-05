import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { adminGuard } from "@/lib/admin";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";
import { checkVersionConflict, recordThemeVersion } from "@/lib/theme-versioning";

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
      // 同版本内容变化时拒绝，避免静默覆盖历史；内容一致则幂等跳过
      const check = await checkVersionConflict(
        updated.id,
        updated.version,
        updated.tokens,
      );
      if (!check.ok) {
        return NextResponse.json(
          { error: check.error, currentVersion: updated.version },
          { status: 409 },
        );
      }
      if (!check.exists) {
        await recordThemeVersion(
          updated.id,
          updated.version,
          updated.tokens,
          "Published from admin",
        );
      }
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
