import { PrismaClient } from "@prisma/client";

/**
 * 清理过期的认证记录。
 *
 * - 过期会话：`Session.expiresAt <= now()`（`getSession` 只读不写库，
 *   不清理的话表只增不减）
 * - 过期或已使用的令牌：`AuthToken.expiresAt <= now()` 或 `usedAt != null`
 *
 * 默认只统计不删除，加 `--fix` 才真正执行。
 *
 * 用法：
 *   npx tsx scripts/cleanup-expired-auth.ts          # 只看数量
 *   npx tsx scripts/cleanup-expired-auth.ts --fix    # 真删
 */
const prisma = new PrismaClient();
const fix = process.argv.includes("--fix");

async function main() {
  const now = new Date();

  const [expiredSessions, staleTokens] = await Promise.all([
    prisma.session.count({ where: { expiresAt: { lte: now } } }),
    prisma.authToken.count({
      where: {
        OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }],
      },
    }),
  ]);

  console.log(`过期会话: ${expiredSessions}`);
  console.log(`过期或已使用的令牌: ${staleTokens}`);

  if (!fix) {
    console.log("\n这是预览模式，未做任何修改。加 --fix 真正删除。");
    return;
  }

  const sessions = await prisma.session.deleteMany({
    where: { expiresAt: { lte: now } },
  });
  const tokens = await prisma.authToken.deleteMany({
    where: {
      OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }],
    },
  });

  console.log(`\n已删除会话 ${sessions.count} 条、令牌 ${tokens.count} 条。`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
