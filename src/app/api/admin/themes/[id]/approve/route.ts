import { NextResponse } from "next/server";
import { adminWriteGuard } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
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

      // 审核通过等于首次发布，写一条版本记录
      await tx.themeVersion.create({
        data: {
          themeId: id,
          version: updated.version,
          tokens: updated.tokens as object,
          changelog: "Approved",
        },
      });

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
    throw error;
  }
}

class ConcurrentReviewError extends Error {}
