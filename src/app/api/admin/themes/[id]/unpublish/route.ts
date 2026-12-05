import { NextResponse } from "next/server";
import { adminWriteGuard } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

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

  const theme = await prisma.theme.update({
    where: { id },
    data: { status: "draft" },
  });

  return NextResponse.json({ theme });
}
