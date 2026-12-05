import type { Prisma } from "@prisma/client";

export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 100_000;

export type ThemeListParams = {
  q?: string | null;
  tag?: string | null;
  sort?: string | null;
  page?: number | string | null;
  pageSize?: number | string | null;
};

function toPositiveInt(value: unknown, fallback: number): number {
  const text = String(value ?? "").trim();
  const parsed = Number.parseInt(text, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function parsePageParam(raw: unknown): number {
  return Math.min(toPositiveInt(raw, 1), MAX_PAGE);
}

export function parsePageSizeParam(raw: unknown): number {
  return Math.min(toPositiveInt(raw, DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
}

export function buildPublishedThemeWhere(
  params: Pick<ThemeListParams, "q" | "tag">,
): Prisma.ThemeWhereInput {
  const q = params.q?.trim() ?? "";
  const tag = params.tag?.trim() ?? "";
  const where: Prisma.ThemeWhereInput = { status: "published" };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
  }
  if (tag) where.tags = { has: tag };
  return where;
}

export function buildPublishedThemeOrderBy(
  sort?: string | null,
): Prisma.ThemeOrderByWithRelationInput[] {
  const primary: Prisma.ThemeOrderByWithRelationInput =
    sort === "downloads"
      ? { downloads: "desc" }
      : sort === "favorites"
        ? { favorites: "desc" }
        : { createdAt: "desc" };
  // id 做 tiebreaker：时间戳或计数相同时，翻页顺序保持一致
  return [primary, { id: "desc" }];
}
