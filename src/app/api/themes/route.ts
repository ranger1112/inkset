import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const tag = searchParams.get("tag")?.trim() ?? "";
  const sort = searchParams.get("sort") ?? "new";

  const where: Prisma.ThemeWhereInput = { status: "published" };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
  }
  if (tag) where.tags = { has: tag };

  const orderBy: Prisma.ThemeOrderByWithRelationInput =
    sort === "downloads"
      ? { downloads: "desc" }
      : sort === "favorites"
        ? { favorites: "desc" }
        : { createdAt: "desc" };

  const themes = await prisma.theme.findMany({
    where,
    orderBy,
    take: 100,
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      category: true,
      tags: true,
      version: true,
      ownerType: true,
      downloads: true,
      favorites: true,
      tokens: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ themes });
}
