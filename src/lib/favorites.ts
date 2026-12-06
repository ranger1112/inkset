import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pickPreviewTokens } from "@/lib/theme-preview";

export type Actor =
  | { kind: "user"; userId: string }
  | { kind: "guest"; guestId: string };

function actorWhere(actor: Actor) {
  return actor.kind === "user"
    ? { userId: actor.userId }
    : { guestId: actor.guestId };
}

function actorData(actor: Actor) {
  return actor.kind === "user"
    ? { userId: actor.userId, guestId: null }
    : { userId: null, guestId: actor.guestId };
}

function isUniqueViolation(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
  );
}

/**
 * 加收藏。幂等：重复收藏不会重复计数。
 *
 * 靠唯一约束而不是「先查后插」——两个并发请求只会有一条能 insert
 * 成功，另一条走 P2002 分支直接返回当前计数。
 */
export async function addFavorite(
  actor: Actor,
  themeId: string,
): Promise<{ count: number; created: boolean }> {
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.favorite.create({
        data: { ...actorData(actor), themeId },
      });
      const theme = await tx.theme.update({
        where: { id: themeId },
        data: { favorites: { increment: 1 } },
        select: { favorites: true },
      });
      return theme.favorites;
    });
    return { count: result, created: true };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const theme = await prisma.theme.findUnique({
        where: { id: themeId },
        select: { favorites: true },
      });
      return { count: theme?.favorites ?? 0, created: false };
    }
    throw error;
  }
}

/** 取消收藏。幂等：没有这条记录时什么都不做。 */
export async function removeFavorite(
  actor: Actor,
  themeId: string,
): Promise<{ count: number; removed: boolean }> {
  return prisma.$transaction(async (tx) => {
    const deleted = await tx.favorite.deleteMany({
      where: { ...actorWhere(actor), themeId },
    });

    if (deleted.count === 0) {
      const theme = await tx.theme.findUnique({
        where: { id: themeId },
        select: { favorites: true },
      });
      return { count: theme?.favorites ?? 0, removed: false };
    }

    const theme = await tx.theme.update({
      where: { id: themeId },
      data: { favorites: { decrement: deleted.count } },
      select: { favorites: true },
    });

    // 理论上不会低于 0；万一历史数据有漂移，兜底夹一次
    if (theme.favorites < 0) {
      const fixed = await tx.theme.update({
        where: { id: themeId },
        data: { favorites: 0 },
        select: { favorites: true },
      });
      return { count: fixed.favorites, removed: true };
    }

    return { count: theme.favorites, removed: true };
  });
}

export async function listFavoriteThemeIds(actor: Actor): Promise<string[]> {
  const rows = await prisma.favorite.findMany({
    where: actorWhere(actor),
    select: { themeId: true },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => row.themeId);
}

export async function listFavoriteThemes(actor: Actor) {
  const rows = await prisma.favorite.findMany({
    where: { ...actorWhere(actor), theme: { status: "published" } },
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      theme: {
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
        },
      },
    },
  });

  return rows.map((row) => {
    const { tokens, ...theme } = row.theme;
    return {
      createdAt: row.createdAt,
      theme: { ...theme, preview: pickPreviewTokens(tokens) },
    };
  });
}

/**
 * 把游客收藏并入账号。
 *
 * 两种分支都不会让计数漂移：
 * - 改归属：1 行还是 1 行，计数本来就算过，不动
 * - 两行并一行：删掉游客行，重算该主题（顺手修复历史漂移）
 *
 * 幂等：重放一个过期的游客 cookie 找不到任何行，什么都不会发生。
 */
export async function mergeGuestFavorites(
  userId: string,
  guestId: string,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const existing = new Set(
      (
        await tx.favorite.findMany({
          where: { userId },
          select: { themeId: true },
        })
      ).map((row) => row.themeId),
    );

    const guestRows = await tx.favorite.findMany({
      where: { guestId },
      select: { id: true, themeId: true },
    });

    let moved = 0;

    for (const row of guestRows) {
      if (!existing.has(row.themeId)) {
        await tx.favorite.update({
          where: { id: row.id },
          data: { userId, guestId: null },
        });
        existing.add(row.themeId);
        moved += 1;
      } else {
        await tx.favorite.delete({ where: { id: row.id } });
        const count = await tx.favorite.count({ where: { themeId: row.themeId } });
        await tx.theme.update({
          where: { id: row.themeId },
          data: { favorites: count },
        });
      }
    }

    return moved;
  });
}
