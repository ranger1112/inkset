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

  // 官方主题下架回草稿（管理员还能继续改）；
  // 社区主题下架置 taken_down，锁定后创作者不能自行再提交。
  const nextStatus = existing.ownerType === "community" ? "taken_down" : "draft";

  const theme = await prisma.theme.update({
    where: { id },
    data: { status: nextStatus },
  });

  return NextResponse.json({ theme });
}
