import { logger, errorMessage } from "./logger";

export type RateLimitOptions = {
  /** 窗口内允许的失败次数，达到后触发锁定 */
  maxFailures: number;
  /** 失败计数窗口长度 */
  windowMs: number;
  /** 达到阈值后的锁定时间 */
  lockoutMs: number;
};

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterMs: number };

export type RateLimitEntry = {
  failures: number;
  windowStart: number;
  lockedUntil: number;
};

export type EntryUpdate = {
  entry: RateLimitEntry | null;
  decision: RateLimitDecision;
};

export type EntryUpdater = (
  current: RateLimitEntry | null,
  now: number,
) => EntryUpdate;

/**
 * 限流状态的持久化层。
 *
 * 生产环境默认走 Postgres（多实例共享、重启不丢），开发/纯函数回归
 * 默认走内存。所有方法都是异步的——两种后端对调用方的形态必须一致。
 *
 * `namespace` 让不同限流器即使使用相同的业务 key（比如都叫 `ip:1.2.3.4`）
 * 也不会互相覆盖；它由每个 limiter 实例固定传入。
 */
export interface RateLimitStore {
  read(namespace: string, key: string): Promise<RateLimitEntry | null>;
  update(
    namespace: string,
    key: string,
    now: number,
    updater: EntryUpdater,
  ): Promise<RateLimitDecision>;
  delete(namespace: string, key: string): Promise<void>;
  clear(namespace: string): Promise<void>;
}

const ALLOWED: RateLimitDecision = { allowed: true };

const deny = (retryAfterMs: number): RateLimitDecision => ({
  allowed: false,
  retryAfterMs: Math.max(1, retryAfterMs),
});

/** 进程内实现：单元测试与本地开发用，重启清零、多实例不共享。 */
export class MemoryRateLimitStore implements RateLimitStore {
  // 兜底上限：长期单实例运行 memory 模式时，不让任意 key 把 Map 撑爆。
  // 生产默认使用 Postgres 存储，不受这里影响。
  private static readonly MAX_ENTRIES = 10_000;
  private readonly entries = new Map<string, RateLimitEntry>();

  private storageKey(namespace: string, key: string) {
    return `${namespace}\u0000${key}`;
  }

  async read(namespace: string, key: string): Promise<RateLimitEntry | null> {
    const entry = this.entries.get(this.storageKey(namespace, key));
    return entry ? { ...entry } : null;
  }

  async update(
    namespace: string,
    key: string,
    now: number,
    updater: EntryUpdater,
  ): Promise<RateLimitDecision> {
    const storageKey = this.storageKey(namespace, key);
    const current = this.entries.get(storageKey) ?? null;
    const { entry, decision } = updater(current, now);

    if (entry) {
      this.entries.set(storageKey, entry);
      this.prune(now);
    } else {
      this.entries.delete(storageKey);
    }

    return decision;
  }

  private prune(now: number) {
    if (this.entries.size <= MemoryRateLimitStore.MAX_ENTRIES) return;
    const overflow = this.entries.size - MemoryRateLimitStore.MAX_ENTRIES;
    let removed = 0;

    // 先淘汰未锁定的最早 key，尽量不丢掉正在生效的锁定
    for (const [key, entry] of this.entries) {
      if (entry.lockedUntil > now) continue;
      this.entries.delete(key);
      removed += 1;
      if (removed >= overflow) return;
    }

    // 全部都在锁定期内时仍然要守住硬上限，避免内存无界
    for (const key of this.entries.keys()) {
      this.entries.delete(key);
      removed += 1;
      if (removed >= overflow) return;
    }
  }

  async delete(namespace: string, key: string): Promise<void> {
    this.entries.delete(this.storageKey(namespace, key));
  }

  async clear(namespace: string): Promise<void> {
    const prefix = `${namespace}\u0000`;
    for (const storageKey of this.entries.keys()) {
      if (storageKey.startsWith(prefix)) this.entries.delete(storageKey);
    }
  }
}

// —— 纯决策函数：两种存储后端共用，方便在不碰数据库的情况下测语义 ——

function evaluateFailureCheck(
  entry: RateLimitEntry | null,
  now: number,
): RateLimitDecision {
  if (!entry) return ALLOWED;
  if (entry.lockedUntil > now) return deny(entry.lockedUntil - now);
  return ALLOWED;
}

function evaluateFailureUpdate(
  entry: RateLimitEntry | null,
  now: number,
  options: RateLimitOptions,
): EntryUpdate {
  let next = entry;

  // 锁定优先于窗口：即使未来配置出 lockoutMs > windowMs，也不能
  // 因为窗口过期而提前清掉锁定。
  if (next && next.lockedUntil > now) {
    return { entry: next, decision: deny(next.lockedUntil - now) };
  }

  if (!next || next.windowStart + options.windowMs <= now) {
    next = { failures: 0, windowStart: now, lockedUntil: 0 };
  }

  next = { ...next, failures: next.failures + 1 };

  if (next.failures >= options.maxFailures) {
    next = {
      failures: 0,
      windowStart: now,
      lockedUntil: now + options.lockoutMs,
    };
  }

  return {
    entry: next,
    decision: evaluateFailureCheck(next, now),
  };
}

function evaluateQuotaCheck(
  entry: RateLimitEntry | null,
  now: number,
  options: RateLimitOptions,
): RateLimitDecision {
  if (!entry) return ALLOWED;
  if (entry.lockedUntil > now) return deny(entry.lockedUntil - now);
  if (entry.windowStart + options.windowMs <= now) return ALLOWED;
  if (entry.failures <= options.maxFailures) return ALLOWED;
  return deny(entry.windowStart + options.windowMs - now);
}

function evaluateQuotaUpdate(
  entry: RateLimitEntry | null,
  now: number,
  options: RateLimitOptions,
): EntryUpdate {
  let next = entry;

  if (next && next.lockedUntil > now) {
    return { entry: next, decision: deny(next.lockedUntil - now) };
  }

  if (!next || next.windowStart + options.windowMs <= now) {
    next = { failures: 0, windowStart: now, lockedUntil: 0 };
  }

  next = { ...next, failures: next.failures + 1 };

  if (next.failures > options.maxFailures && options.lockoutMs > 0) {
    next = { ...next, lockedUntil: now + options.lockoutMs };
  }

  return {
    entry: next,
    decision: evaluateQuotaCheck(next, now, options),
  };
}

export type LimiterConfig = RateLimitOptions & {
  /** 同一 Postgres 表内的逻辑分区，必须全局唯一 */
  namespace: string;
};

abstract class BaseLimiter {
  constructor(
    protected readonly config: LimiterConfig,
    private readonly store?: RateLimitStore,
    private readonly now: () => number = Date.now,
  ) {}

  protected async getStore(): Promise<RateLimitStore> {
    return this.store ?? getDefaultRateLimitStore();
  }

  protected time(): number {
    return this.now();
  }
}

/**
 * 只统计失败的限流器：登录密码错、令牌无效。
 */
export class FailureLimiter extends BaseLimiter {
  async check(key: string): Promise<RateLimitDecision> {
    const store = await this.getStore();
    return evaluateFailureCheck(
      await store.read(this.config.namespace, key),
      this.time(),
    );
  }

  /** 记录一次失败，返回记录后是否仍允许继续尝试 */
  async recordFailure(key: string): Promise<RateLimitDecision> {
    const store = await this.getStore();
    return store.update(
      this.config.namespace,
      key,
      this.time(),
      (entry, now) => evaluateFailureUpdate(entry, now, this.config),
    );
  }

  async recordSuccess(key: string): Promise<void> {
    const store = await this.getStore();
    await store.delete(this.config.namespace, key);
  }
}

/**
 * 固定窗口配额限流：每次尝试都计数，不管成败。
 *
 * 和 FailureLimiter 的区别是语义——注册 / 找回密码 / 重发验证
 * 不需要「失败」这个概念，任何一次调用都要占用配额。
 */
export class QuotaLimiter extends BaseLimiter {
  async check(key: string): Promise<RateLimitDecision> {
    const store = await this.getStore();
    return evaluateQuotaCheck(
      await store.read(this.config.namespace, key),
      this.time(),
      this.config,
    );
  }

  /** 占用一次配额，返回占用后是否仍允许 */
  async consume(key: string): Promise<RateLimitDecision> {
    const store = await this.getStore();
    return store.update(
      this.config.namespace,
      key,
      this.time(),
      (entry, now) => evaluateQuotaUpdate(entry, now, this.config),
    );
  }
}

/**
 * 生产环境默认使用 Postgres 共享存储；本地开发和 `npm run check` 默认
 * 使用内存实现，保持无数据库依赖。
 *
 * 显式配置优先：`RATE_LIMIT_STORE=postgres|memory`。
 */
export function rateLimitStoreMode(): "postgres" | "memory" {
  const configured = process.env.RATE_LIMIT_STORE?.trim().toLowerCase();
  if (configured === "postgres" || configured === "memory") return configured;
  return process.env.NODE_ENV === "production" ? "postgres" : "memory";
}

let defaultStore: Promise<RateLimitStore> | null = null;

export function getDefaultRateLimitStore(): Promise<RateLimitStore> {
  if (!defaultStore) {
    defaultStore = (async () => {
      if (rateLimitStoreMode() === "postgres") {
        const { PostgresRateLimitStore } = await import("./rate-limit-postgres");
        return new PostgresRateLimitStore();
      }
      return new MemoryRateLimitStore();
    })().catch((error: unknown) => {
      defaultStore = null;
      logger.error("rate_limit.store_init_failed", {
        message: errorMessage(error),
      });
      throw error;
    });
  }
  return defaultStore;
}
