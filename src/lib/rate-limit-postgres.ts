import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import type {
  EntryUpdater,
  RateLimitDecision,
  RateLimitEntry,
  RateLimitStore,
} from "./rate-limit";

/**
 * Postgres 共享限流存储。
 *
 * 每个 (namespace, key) 一行；key 存 SHA-256 摘要，避免把邮箱 / IP 明文
 * 写进数据库。更新流程在一个事务里完成：
 *
 *   INSERT ... ON CONFLICT DO NOTHING
 *   SELECT ... FOR UPDATE
 *   按当前值计算并写回
 *
 * 行锁保证多实例并发时同一 key 的读-改-写是串行的。窗口时间用应用侧
 * epoch 毫秒，部署时保证 NTP 同步即可。
 */

const PRUNE_EVERY = 256;
// 最长窗口是 1 小时（导入/游客收藏）；保留 2 小时足够，避免被随机
// key 洪水把表撑到按天增长。
const RETENTION_MS = 2 * 60 * 60 * 1000;

type Row = {
  failures: number;
  windowStart: bigint;
  lockedUntil: bigint;
};

function hashKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

function toEntry(row: Row): RateLimitEntry {
  return {
    failures: Number(row.failures),
    windowStart: Number(row.windowStart),
    lockedUntil: Number(row.lockedUntil),
  };
}

export class PostgresRateLimitStore implements RateLimitStore {
  private operations = 0;

  constructor(private readonly client: typeof prisma = prisma) {}

  async read(namespace: string, key: string): Promise<RateLimitEntry | null> {
    const rows = await this.client.$queryRaw<Row[]>`
      SELECT "failures", "windowStart", "lockedUntil"
      FROM "RateLimitEntry"
      WHERE "namespace" = ${namespace} AND "key" = ${hashKey(key)}
      LIMIT 1
    `;
    return rows[0] ? toEntry(rows[0]) : null;
  }

  async update(
    namespace: string,
    key: string,
    now: number,
    updater: EntryUpdater,
  ): Promise<RateLimitDecision> {
    const hashed = hashKey(key);
    const timestamp = new Date(now);

    const decision = await this.client.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "RateLimitEntry"
          ("namespace", "key", "failures", "windowStart", "lockedUntil", "updatedAt")
        VALUES
          (${namespace}, ${hashed}, 0, ${BigInt(now)}, 0, ${timestamp})
        ON CONFLICT ("namespace", "key") DO NOTHING
      `;

      const rows = await tx.$queryRaw<Row[]>`
        SELECT "failures", "windowStart", "lockedUntil"
        FROM "RateLimitEntry"
        WHERE "namespace" = ${namespace} AND "key" = ${hashed}
        FOR UPDATE
      `;

      const { entry, decision } = updater(
        rows[0] ? toEntry(rows[0]) : null,
        now,
      );

      if (entry) {
        await tx.$executeRaw`
          UPDATE "RateLimitEntry"
          SET "failures" = ${entry.failures},
              "windowStart" = ${BigInt(entry.windowStart)},
              "lockedUntil" = ${BigInt(entry.lockedUntil)},
              "updatedAt" = ${timestamp}
          WHERE "namespace" = ${namespace} AND "key" = ${hashed}
        `;
      } else {
        await tx.$executeRaw`
          DELETE FROM "RateLimitEntry"
          WHERE "namespace" = ${namespace} AND "key" = ${hashed}
        `;
      }

      return decision;
    });

    this.operations += 1;
    if (this.operations % PRUNE_EVERY === 0) {
      void this.prune().catch(() => {
        // 清理失败不影响限流判定；下次再试
      });
    }

    return decision;
  }

  async delete(namespace: string, key: string): Promise<void> {
    await this.client.rateLimitEntry.deleteMany({
      where: { namespace, key: hashKey(key) },
    });
  }

  async clear(namespace: string): Promise<void> {
    await this.client.rateLimitEntry.deleteMany({ where: { namespace } });
  }

  /** 删除 2 小时没有更新的行；由 update 低频率触发，也可以手动调用 */
  async prune(): Promise<void> {
    await this.client.rateLimitEntry.deleteMany({
      where: { updatedAt: { lt: new Date(Date.now() - RETENTION_MS) } },
    });
  }
}
