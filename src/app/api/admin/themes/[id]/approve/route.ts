import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { adminWriteGuard } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { checkVersionConflict } from "@/lib/theme-versioning";
import { REVIEW_TRANSITIONS, badTransition, canTransition } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * 审核通过：pending → published，并写入版本记录。
 *
 * 状态迁移用条件 updateMany（where 里带 status），与版本记录放在
 * 同一个事务里：两个管理员同时点「通过」时只有一个能成功，
 * 也不会出现「状态改了但版本记录没写」的半截结果。
 */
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

  if (!canTransition(REVIEW_TRANSITIONS, existing.status, "published")) {
    return badTransition(existing.status, "published");
  }

  try {
    const theme = await prisma.$transaction(async (tx) => {
      const moved = await tx.theme.updateMany({
        where: { id, status: "pending" },
        data: { status: "published", reviewNote: null },
      });
      if (moved.count !== 1) {
        // 事务里不能直接 return 响应，抛一个哨兵再由外层转换
        throw new ConcurrentReviewError();
      }

      const updated = await tx.theme.findUniqueOrThrow({ where: { id } });

      // 在事务内用刚读到的 version/tokens 重新校验，避免
      // admin PUT 在预检查和写版本记录之间插进来造成版本历史断档。
      const check = await checkVersionConflict(
        id,
        updated.version,
        updated.tokens,
        tx,
      );
      if (!check.ok) throw new VersionConflictError(check.error);

      // 首次发布写版本记录；同版本同内容的重复审核是幂等的，
      // 不重复插入（ThemeVersion 有 (themeId, version) 唯一约束）。
      if (!check.exists) {
        await tx.themeVersion.create({
          data: {
            themeId: id,
            version: updated.version,
            tokens: updated.tokens as object,
            changelog: "Approved",
          },
        });
      }

      return updated;
    });

    return NextResponse.json({ theme });
  } catch (error) {
    if (error instanceof ConcurrentReviewError) {
      return NextResponse.json(
        { error: "主题状态已被其他人改动，请刷新后重试" },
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

class ConcurrentReviewError extends Error {}

class VersionConflictError extends Error {}
