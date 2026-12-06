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

  const check = await checkVersionConflict(id, existing.version, existing.tokens);
  if (!check.ok) {
    return NextResponse.json(
      { error: check.error, currentVersion: existing.version },
      { status: 409 },
    );
  }

  // 状态变更与版本记录放在同一事务里，避免「发布成功但版本没写」的半截状态
  const theme = await prisma.$transaction(async (tx) => {
    const updated = await tx.theme.update({
      where: { id },
      data: { status: "published" },
    });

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

    return updated;
  });

  return NextResponse.json({ theme, createdVersion: !check.exists });
}
