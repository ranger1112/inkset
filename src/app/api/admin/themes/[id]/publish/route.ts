import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { adminWriteGuard } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { checkVersionConflict } from "@/lib/theme-versioning";

export async function POST(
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

  try {
    // 状态变更与版本记录放在同一事务里，避免「发布成功但版本没写」的
    // 半截状态；条件 updateMany 同时挡住并发发布和绕过审核的状态。
    const result = await prisma.$transaction(async (tx) => {
      const moved = await tx.theme.updateMany({
        where: { id, status: { in: ["draft", "published"] } },
        data: { status: "published" },
      });
      if (moved.count !== 1) throw new PublishStateError();

      const updated = await tx.theme.findUniqueOrThrow({ where: { id } });

      // 事务内重新校验，避免 admin PUT 在预检查和写版本记录之间插进来
      const check = await checkVersionConflict(
        id,
        updated.version,
        updated.tokens,
        tx,
      );
      if (!check.ok) throw new VersionConflictError(check.error);

      if (!check.exists) {
        await tx.themeVersion.create({
          data: {
            themeId: id,
            version: updated.version,
            tokens: updated.tokens as object,
            changelog: "Published",
          },
        });
      }

      return { theme: updated, createdVersion: !check.exists };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PublishStateError) {
      return NextResponse.json(
        { error: "当前状态不能直接发布，请走审核或先把主题改为草稿" },
        { status: 409 },
      );
    }
    if (error instanceof VersionConflictError) {
      return NextResponse.json(
        { error: error.message, currentVersion: existing.version },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "版本记录已被其他操作写入，请刷新后重试" },
        { status: 409 },
      );
    }
    throw error;
  }
}

class PublishStateError extends Error {}

class VersionConflictError extends Error {}
