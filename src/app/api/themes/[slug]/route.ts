import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  // 只返回公开字段，避免把 ownerId / coverUrl 等内部信息暴露给匿名访问者
  const theme = await prisma.theme.findFirst({
    where: { slug, status: "published" },
    select: {
      schemaVersion: true,
      slug: true,
      name: true,
      description: true,
      platform: true,
      category: true,
      tags: true,
      license: true,
      version: true,
      price: true,
      currency: true,
      tokens: true,
      ownerType: true,
      downloads: true,
      favorites: true,
      owner: { select: { name: true, handle: true } },
    },
  });

  if (!theme) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  return NextResponse.json({ theme });
}
