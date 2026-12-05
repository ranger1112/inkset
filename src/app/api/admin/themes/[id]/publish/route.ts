import { NextResponse } from "next/server";
import { adminWriteGuard } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { checkVersionConflict, recordThemeVersion } from "@/lib/theme-versioning";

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

  const theme = await prisma.theme.update({
    where: { id },
    data: { status: "published" },
  });

  if (!check.exists) {
    await recordThemeVersion(id, theme.version, theme.tokens, "Published");
  }

  return NextResponse.json({ theme, createdVersion: !check.exists });
}
