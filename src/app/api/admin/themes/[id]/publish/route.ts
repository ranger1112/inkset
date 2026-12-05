import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { adminGuard } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

export async function POST(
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

  const theme = await prisma.theme.update({
    where: { id },
    data: { status: "published" },
  });

  await prisma.themeVersion.upsert({
    where: { themeId_version: { themeId: theme.id, version: theme.version } },
    update: { tokens: theme.tokens as Prisma.InputJsonValue },
    create: {
      themeId: theme.id,
      version: theme.version,
      tokens: theme.tokens as Prisma.InputJsonValue,
      changelog: "Published",
    },
  });

  return NextResponse.json({ theme });
}
