import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { adminGuard, adminWriteGuard } from "@/lib/admin";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";
import { checkVersionConflict } from "@/lib/theme-versioning";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await adminGuard();
  if (!guard.ok) return guard.response;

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
  const guard = await adminWriteGuard(req);
  if (!guard.ok) return guard.response;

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
    // 更新与版本校验/记录同一事务：发布成功但版本没写会让历史断档
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.theme.update({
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

      // 在事务内用刚写入的值校验，避免并发发布在预检查之后插进来
      const check = await checkVersionConflict(
        saved.id,
        saved.version,
        saved.tokens,
        tx,
      );
      if (!check.ok) throw new VersionConflictError(check.error);

      // 只有发布态才写版本记录；草稿改动不占用版本历史
      if (status === "published" && !check.exists) {
        await tx.themeVersion.create({
          data: {
            themeId: saved.id,
            version: saved.version,
            tokens: saved.tokens as Prisma.InputJsonValue,
            changelog: "Published from admin",
          },
        });
      }

      return saved;
    });

    return NextResponse.json({ theme: updated });
  } catch (error) {
    if (error instanceof VersionConflictError) {
      return NextResponse.json(
        { error: error.message, currentVersion: theme.version },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json({ error: "这个 slug 已经被占用了" }, { status: 409 });
    }
    throw error;
  }
}

class VersionConflictError extends Error {}
