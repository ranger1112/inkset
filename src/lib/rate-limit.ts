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

type Entry = {
  failures: number;
  windowStart: number;
  lockedUntil: number;
};

const PRUNE_THRESHOLD = 1000;

/**
 * 进程内失败限流器。
 *
 * 只用于 P0 单实例场景：重启即清空，多实例之间不共享。公开部署时应换成
 * Redis 等共享存储，否则横向扩容后每个实例各算各的。
 */
export class FailureLimiter {
  private readonly entries = new Map<string, Entry>();
  private readonly now: () => number;

  constructor(
    private readonly options: RateLimitOptions,
    now: () => number = Date.now,
  ) {
    this.now = now;
  }

  check(key: string): RateLimitDecision {
    const entry = this.entries.get(key);
    if (!entry) return { allowed: true };

    const current = this.now();
    if (entry.lockedUntil > current) {
      return { allowed: false, retryAfterMs: entry.lockedUntil - current };
    }
    return { allowed: true };
  }

  /** 记录一次失败，返回记录后是否仍允许继续尝试 */
  recordFailure(key: string): RateLimitDecision {
    const current = this.now();
    let entry = this.entries.get(key);

    if (!entry || entry.windowStart + this.options.windowMs <= current) {
      entry = { failures: 0, windowStart: current, lockedUntil: 0 };
    }

    entry.failures += 1;
    if (entry.failures >= this.options.maxFailures) {
      entry.lockedUntil = current + this.options.lockoutMs;
      entry.failures = 0;
      entry.windowStart = current;
    }

    this.entries.set(key, entry);
    this.prune(current);

    if (entry.lockedUntil > current) {
      return { allowed: false, retryAfterMs: entry.lockedUntil - current };
    }
    return { allowed: true };
  }

  recordSuccess(key: string) {
    this.entries.delete(key);
  }

  reset() {
    this.entries.clear();
  }

  private prune(current: number) {
    if (this.entries.size < PRUNE_THRESHOLD) return;
    for (const [key, entry] of this.entries) {
      const expiresAt = Math.max(
        entry.windowStart + this.options.windowMs,
        entry.lockedUntil,
      );
      if (expiresAt <= current) this.entries.delete(key);
    }
  }
}
