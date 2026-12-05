import { NextResponse } from "next/server";
import { adminWriteGuard } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { recordThemeVersion } from "@/lib/theme-versioning";
import { REVIEW_TRANSITIONS, badTransition, canTransition } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/** 审核通过：pending → published，并写入版本记录 */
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

  const theme = await prisma.theme.update({
    where: { id },
    data: { status: "published", reviewNote: null },
  });

  // 审核通过等于首次发布，写一条版本记录
  await recordThemeVersion(id, theme.version, theme.tokens, "Approved");

  return NextResponse.json({ theme });
}
