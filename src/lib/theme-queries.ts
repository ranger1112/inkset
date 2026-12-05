import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export type ThemeListParams = {
  q?: string;
  tag?: string;
  sort?: string;
};

export async function listPublishedThemes(params: ThemeListParams) {
  const q = params.q?.trim() ?? "";
  const tag = params.tag?.trim() ?? "";
  const sort = params.sort ?? "new";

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

  return prisma.theme.findMany({
    where,
    orderBy,
    take: 100,
  });
}

export async function listPublishedTags() {
  const rows = await prisma.theme.findMany({
    where: { status: "published" },
    select: { tags: true },
  });
  return [...new Set(rows.flatMap((row) => row.tags))].sort();
}
