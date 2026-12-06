/**
 * Postgres 共享限流的集成回归。
 *
 * 需要数据库与 `RateLimitEntry` 表（先跑 `prisma migrate deploy`）。
 * CI 在 migrate 之后执行；本地可以：
 *   docker compose up -d db && npx prisma migrate deploy && npx tsx scripts/check-rate-limit-postgres.ts
 */
import { prisma } from "../src/lib/prisma";
import { PostgresRateLimitStore } from "../src/lib/rate-limit-postgres";
import {
  FailureLimiter,
  QuotaLimiter,
  type LimiterConfig,
} from "../src/lib/rate-limit";

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

async function main() {
  const namespace = `check-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const quotaNamespace = `${namespace}-quota`;
  const store = new PostgresRateLimitStore(prisma);

  let now = 1_000_000;
  const clock = () => now;

  const failureConfig: LimiterConfig = {
    namespace,
    maxFailures: 2,
    windowMs: 10_000,
    lockoutMs: 30_000,
  };

  const limiter = new FailureLimiter(failureConfig, store, clock);

  check("初始允许", (await limiter.check("client")).allowed);
  check("第 1 次失败后允许", (await limiter.recordFailure("client")).allowed);

  const denied = await limiter.recordFailure("client");
  check("第 2 次失败触发锁定", !denied.allowed);
  if (!denied.allowed) {
    check("锁定剩余时间正确", denied.retryAfterMs === 30_000);
  }

  // 换一个 limiter 实例、同一个 store：模拟另一个应用实例
  const otherInstance = new FailureLimiter(failureConfig, store, clock);
  const shared = await otherInstance.check("client");
  check("另一实例共享同一锁定状态", !shared.allowed);

  now += 30_000;
  check("锁定到期后恢复", (await otherInstance.check("client")).allowed);

  await limiter.recordSuccess("client");
  check("成功后清除状态", (await otherInstance.check("client")).allowed);

  const quota = new QuotaLimiter(
    {
      namespace: quotaNamespace,
      maxFailures: 2,
      windowMs: 60_000,
      lockoutMs: 0,
    },
    store,
    clock,
  );

  check("配额首次消费允许", (await quota.consume("user")).allowed);
  check("配额第二次消费允许", (await quota.consume("user")).allowed);
  check("配额第三次消费拒绝", !(await quota.consume("user")).allowed);
  check("配额耗尽后 check 拒绝", !(await quota.check("user")).allowed);

  now += 60_000;
  check("窗口重置后恢复", (await quota.check("user")).allowed);

  // 并发失败请求：行锁必须把同一 key 的读-改-写串行化
  const parallelNamespace = `${namespace}-parallel`;
  const parallel = new FailureLimiter(
    {
      namespace: parallelNamespace,
      maxFailures: 3,
      windowMs: 10_000,
      lockoutMs: 30_000,
    },
    store,
    clock,
  );
  const results = await Promise.all(
    Array.from({ length: 8 }, () => parallel.recordFailure("same")),
  );
  check("并发失败请求全部有结果", results.length === 8);
  check("并发后同一 key 已锁定", !(await parallel.check("same")).allowed);

  // 不同 namespace 即使业务 key 相同也必须互不影响
  const isolated = new FailureLimiter(
    {
      namespace: `${namespace}-isolated`,
      maxFailures: 1,
      windowMs: 10_000,
      lockoutMs: 30_000,
    },
    store,
    clock,
  );
  await isolated.recordFailure("shared");
  check("不同 namespace 的计数隔离", (await limiter.check("shared")).allowed);

  await store.clear(namespace);
  await store.clear(quotaNamespace);
  await store.clear(parallelNamespace);
  await store.clear(`${namespace}-isolated`);
  const remaining = await prisma.rateLimitEntry.count({
    where: { namespace: { startsWith: namespace } },
  });
  check("测试数据清理完成", remaining === 0);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    if (failures > 0) {
      console.error(`${failures} 项失败`);
      process.exitCode = 1;
    } else {
      console.log("全部通过");
    }
  });
