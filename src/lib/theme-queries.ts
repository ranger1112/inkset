import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { pickPreviewTokens, type PreviewTokens } from "./theme-preview";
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
  favorites: true,
  tokens: true,
  createdAt: true,
  // 作者名与 handle 用于在卡片上链接到创作者主页。
  // email 一律不查：公开接口不该带出邮箱。
  owner: { select: { name: true, handle: true } },
} as const satisfies Prisma.ThemeSelect;

type ThemeRow = Prisma.ThemeGetPayload<{ select: typeof PUBLIC_THEME_SELECT }>;

/**
 * 公开列表项只带卡片需要的 token 子集。
 *
 * 完整 tokens 留给 `/api/themes/[slug]` 和排版页；列表页一页最多 100 条，
 * 每条完整 tokens 的理论上限是 64KB，没必要全部发给浏览器。
 */
export type PublicThemeListItem = Omit<ThemeRow, "tokens"> & {
  preview: PreviewTokens;
};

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

  const [rows, total] = await Promise.all([
    prisma.theme.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: PUBLIC_THEME_SELECT,
    }),
    prisma.theme.count({ where }),
  ]);

  const themes = rows.map(toListItem);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  // 手动改 URL 越过末页时，落到最后一页，而不是返回空列表
  if (page > totalPages && total > 0) {
    return listPublishedThemes({ ...params, page: totalPages });
  }

  return { themes, page, pageSize, total, totalPages };
}

function toListItem(row: ThemeRow): PublicThemeListItem {
  const { tokens, ...theme } = row;
  return { ...theme, preview: pickPreviewTokens(tokens) };
}

// 标签变化频率低，短缓存可以避免每个画廊请求都扫一遍全表 tags。
const TAGS_CACHE_MS = 30_000;
let tagsCache: { tags: string[]; expiresAt: number } | null = null;

export async function listPublishedTags(): Promise<string[]> {
  if (tagsCache && tagsCache.expiresAt > Date.now()) return tagsCache.tags;

  // 只展开 tags 列，避免把整行主题（含 tokens JSON）拉回应用层
  const rows = await prisma.$queryRaw<{ tag: string }[]>`
    SELECT tag FROM (
      SELECT DISTINCT unnest("tags") AS tag
      FROM "Theme"
      WHERE "status" = 'published'
    ) AS distinct_tags
    ORDER BY tag ASC
  `;

  const tags = rows.map((row) => row.tag);
  tagsCache = { tags, expiresAt: Date.now() + TAGS_CACHE_MS };
  return tags;
}
