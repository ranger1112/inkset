import { prisma } from "@/lib/prisma";
import type { PublicThemeListItem } from "@/lib/theme-queries";
import { pickPreviewTokens } from "@/lib/theme-preview";

/** handle 只接受小写字母、数字、连字符 */
export const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/;

/** 这些名字留给系统页面，别让用户占了 */
const RESERVED = new Set([
  "admin",
  "api",
  "account",
  "workspace",
  "typeset",
  "themes",
  "login",
  "register",
  "favorites",
  "u",
  "docs",
  "about",
]);

/**
 * 从名字生成一个候选 handle。
 *
 * 中文名转不出有意义的 ASCII，就退回 `user-<随机串>`；
 * 这只是**候选**，最终必须以数据库唯一约束为准。
 */
export function suggestHandle(name: string, seed?: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);

  if (ascii.length >= 2 && HANDLE_REGEX.test(ascii) && !RESERVED.has(ascii)) {
    return ascii;
  }

  const suffix = (seed ?? Math.random().toString(36)).replace(/[^a-z0-9]/g, "").slice(0, 8);
  return `user-${suffix || "00000000"}`;
}

export type CreatorProfile = {
  id: string;
  name: string;
  handle: string;
  createdAt: Date;
  themes: PublicThemeListItem[];
  totalFavorites: number;
};

/**
 * 公开创作者主页。
 *
 * 只返回**已发布**主题——草稿、待审、被驳回的都是创作者自己的事，
 * 不该出现在公开页面上。
 */
export async function getCreatorByHandle(handle: string): Promise<CreatorProfile | null> {
  if (!HANDLE_REGEX.test(handle)) return null;

  const user = await prisma.user.findUnique({
    where: { handle },
    select: {
      id: true,
      name: true,
      handle: true,
      createdAt: true,
      themes: {
        where: { status: "published" },
        orderBy: { updatedAt: "desc" },
        select: {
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
          owner: { select: { name: true, handle: true } },
        },
      },
    },
  });

  if (!user || !user.handle) return null;

  const themes: PublicThemeListItem[] = user.themes.map(
    ({ tokens, ...theme }) => ({
      ...theme,
      preview: pickPreviewTokens(tokens),
    }),
  );

  return {
    id: user.id,
    name: user.name,
    handle: user.handle,
    createdAt: user.createdAt,
    themes,
    totalFavorites: themes.reduce((sum, theme) => sum + theme.favorites, 0),
  };
}

/** 给用户分配 handle；已被占用就加数字后缀重试 */
export async function ensureHandle(userId: string, name: string): Promise<string | null> {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { handle: true },
  });
  if (existing?.handle) return existing.handle;

  const base = suggestHandle(name, userId);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base.slice(0, 26)}-${attempt}`;
    if (RESERVED.has(candidate)) continue;

    try {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: { handle: candidate },
        select: { handle: true },
      });
      return updated.handle;
    } catch {
      // 唯一约束冲突，换一个后缀再试
    }
  }

  return null;
}
