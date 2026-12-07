import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { CREATOR_TRANSITIONS, badTransition, canTransition, getOwnTheme } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/** 撤回：pending → draft，创作者把主题拿回来继续改 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const existing = await getOwnTheme(guard.session.user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  if (!canTransition(CREATOR_TRANSITIONS, existing.status, "draft")) {
    return badTransition(existing.status, "draft");
  }

  // 条件更新：管理员可能刚好在读到 pending 之后批准了这篇主题，
  // 无条件 update 会把 published 打回 draft。
  const moved = await prisma.theme.updateMany({
    where: { id, ownerId: guard.session.user.id, status: "pending" },
    data: { status: "draft" },
  });

  if (moved.count !== 1) {
    return NextResponse.json(
      { error: "主题状态已被改动，请刷新后重试" },
      { status: 409 },
    );
  }

  const theme = await prisma.theme.findUniqueOrThrow({
    where: { id },
    select: { id: true, status: true },
  });

  return NextResponse.json({ theme });
}
