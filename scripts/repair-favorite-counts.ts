import { PrismaClient } from "@prisma/client";

/**
 * 重算 Theme.favorites，修复计数漂移。
 *
 * 正常路径下计数与 Favorite 表在同一个事务里增减，不会漂。可能出问题的是：
 * - 手工改库、直接 delete 用户或主题（级联会跳过计数）
 * - 历史数据迁移
 *
 * 用法：
 *   npx tsx scripts/repair-favorite-counts.ts          # 只报告差异
 *   npx tsx scripts/repair-favorite-counts.ts --fix    # 实际写入
 */
const prisma = new PrismaClient();
const shouldFix = process.argv.includes("--fix");

async function main() {
  const grouped = await prisma.favorite.groupBy({
    by: ["themeId"],
    _count: { _all: true },
  });

  const actual = new Map(grouped.map((row) => [row.themeId, row._count._all]));

  const themes = await prisma.theme.findMany({
    select: { id: true, slug: true, favorites: true },
  });

  let drifted = 0;

  for (const theme of themes) {
    const expected = actual.get(theme.id) ?? 0;
    if (theme.favorites === expected) continue;

    drifted += 1;
    console.log(
      `${theme.slug}: 记录值 ${theme.favorites} → 实际 ${expected}`,
    );

    if (shouldFix) {
      await prisma.theme.update({
        where: { id: theme.id },
        data: { favorites: expected },
      });
    }
  }

  if (drifted === 0) {
    console.log("所有主题的收藏计数都正确");
  } else if (!shouldFix) {
    console.log(`\n${drifted} 个主题有漂移。加 --fix 实际写入。`);
  } else {
    console.log(`\n已修复 ${drifted} 个主题`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
