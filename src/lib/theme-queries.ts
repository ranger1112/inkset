import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  buildPublishedThemeOrderBy,
  buildPublishedThemeWhere,
  parsePageParam,
  parsePageSizeParam,
  type ThemeListParams,
} from "./theme-query-params";

export type { ThemeListParams };

export const PUBLIC_THEME_SELECT = {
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
  // 作者名与 handle 用于在卡片上链接到创作者主页。
  // email 一律不查：公开接口不该带出邮箱。
  owner: { select: { name: true, handle: true } },
} as const satisfies Prisma.ThemeSelect;

export type PublicThemeListItem = Prisma.ThemeGetPayload<{
  select: typeof PUBLIC_THEME_SELECT;
}>;

export type PublishedThemePage = {
  themes: PublicThemeListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export async function listPublishedThemes(
  params: ThemeListParams = {},
): Promise<PublishedThemePage> {
  const page = parsePageParam(params.page);
  const pageSize = parsePageSizeParam(params.pageSize);
  const where = buildPublishedThemeWhere(params);
  const orderBy = buildPublishedThemeOrderBy(params.sort);

  const [themes, total] = await Promise.all([
    prisma.theme.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: PUBLIC_THEME_SELECT,
    }),
    prisma.theme.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  // 手动改 URL 越过末页时，落到最后一页，而不是返回空列表
  if (page > totalPages && total > 0) {
    return listPublishedThemes({ ...params, page: totalPages });
  }

  return { themes, page, pageSize, total, totalPages };
}

export async function listPublishedTags() {
  const rows = await prisma.theme.findMany({
    where: { status: "published" },
    select: { tags: true },
  });
  return [...new Set(rows.flatMap((row) => row.tags))].sort();
}
