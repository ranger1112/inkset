import { NextResponse } from "next/server";
import { FailureLimiter, QuotaLimiter } from "@/lib/rate-limit";
import { logger, errorMessage } from "@/lib/logger";
import { getClientKey } from "@/lib/request-identity";

/**
 * 认证相关限流。
 *
 * 两种语义分开：
 * - FailureLimiter：只统计失败（登录密码错、令牌无效）
 * - QuotaLimiter：每次尝试都计数（注册、找回密码、重发验证）
 *
 * **按 IP 的限流只在能拿到可信 IP 时才生效**（`getClientKey` 返回
 * null 就跳过）。直连部署拿不到可信 IP，此时只有按邮箱 / 用户的
 * 维度在挡——这比「所有匿名请求共用一个桶」安全得多，后者会让
 * 任何人用 10 个请求把全站锁死。
 *
 * 状态存储默认：生产环境 Postgres（多实例共享），本地/测试内存。
 * 见 `src/lib/rate-limit.ts` 的 `rateLimitStoreMode()`。
 *
 * 每个 limiter 都有独立的 namespace：即使两个限流器都用
 * `ip:1.2.3.4` 作为业务键，也不会互相覆盖计数。
 */
const loginIpLimiter = new FailureLimiter({
  namespace: "login-ip",
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

const loginEmailLimiter = new FailureLimiter({
  namespace: "login-email",
  maxFailures: 5,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

const registerIpLimiter = new QuotaLimiter({
  namespace: "register-ip",
  maxFailures: 5,
  windowMs: 60 * 60_000,
  lockoutMs: 0,
});

const forgotEmailLimiter = new QuotaLimiter({
  namespace: "forgot-email",
  maxFailures: 3,
  windowMs: 15 * 60_000,
  lockoutMs: 0,
});

const forgotIpLimiter = new QuotaLimiter({
  namespace: "forgot-ip",
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 0,
});

const tokenIpLimiter = new FailureLimiter({
  namespace: "token-ip",
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

const guestFavoriteIpLimiter = new QuotaLimiter({
  namespace: "guest-favorite-ip",
  maxFailures: 30,
  windowMs: 60 * 60_000,
  lockoutMs: 0,
});

const changePasswordLimiter = new FailureLimiter({
  namespace: "change-password-user",
  maxFailures: 5,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

/**
 * 文章导入配额。
 *
 * 该接口会触发对外抓取，必须限流；键用 userId——登录用户一定拿得到，
 * 不像 IP 那样依赖 TRUST_PROXY。
 */
const importUserLimiter = new QuotaLimiter({
  namespace: "import-user",
  maxFailures: 10,
  windowMs: 60 * 60_000,
  lockoutMs: 0,
});

export function rateLimitedResponse(retryAfterMs: number) {
  return NextResponse.json(
    { error: "尝试次数过多，请稍后再试" },
    {
      status: 429,
      headers: { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))) },
    },
  );
}

/** 登录前检查：有可信 IP 就查 IP 桶，邮箱维度始终生效 */
export async function checkLoginAllowed(
  req: Request,
  email: string,
): Promise<NextResponse | null> {
  const ip = getClientKey(req);
  if (ip) {
    const decision = await loginIpLimiter.check(`ip:${ip}`);
    if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  }

  const byEmail = await loginEmailLimiter.check(`email:${email}`);
  if (!byEmail.allowed) return rateLimitedResponse(byEmail.retryAfterMs);

  return null;
}

export async function recordLoginFailure(
  req: Request,
  email: string,
): Promise<{ allowed: boolean; retryAfterMs: number }[]> {
  const decisions: { allowed: boolean; retryAfterMs: number }[] = [];

  const ip = getClientKey(req);
  if (ip) {
    const decision = await loginIpLimiter.recordFailure(`ip:${ip}`);
    if (!decision.allowed) decisions.push(decision);
  }

  const byEmail = await loginEmailLimiter.recordFailure(`email:${email}`);
  if (!byEmail.allowed) decisions.push(byEmail);

  return decisions;
}

/**
 * 登录成功后的清理是尽力而为：限流存储写失败不应该让一次已经
 * 通过密码校验的登录变成 500。
 */
export async function recordLoginSuccess(req: Request, email: string) {
  try {
    await loginEmailLimiter.recordSuccess(`email:${email}`);
    const ip = getClientKey(req);
    if (ip) await loginIpLimiter.recordSuccess(`ip:${ip}`);
  } catch (error) {
    logger.warn("rate_limit.clear_failed", {
      bucket: "login",
      message: errorMessage(error),
    });
  }
}

/** 注册：只有可信 IP 才能按 IP 限流；拿不到就放开（邮箱唯一约束兜底） */
export async function checkRegisterAllowed(
  req: Request,
): Promise<NextResponse | null> {
  const ip = getClientKey(req);
  if (!ip) return null;

  const decision = await registerIpLimiter.consume(`ip:${ip}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export async function checkForgotAllowed(
  req: Request,
  email: string,
): Promise<NextResponse | null> {
  const byEmail = await forgotEmailLimiter.consume(`email:${email}`);
  if (!byEmail.allowed) return rateLimitedResponse(byEmail.retryAfterMs);

  const ip = getClientKey(req);
  if (ip) {
    const byIp = await forgotIpLimiter.consume(`ip:${ip}`);
    if (!byIp.allowed) return rateLimitedResponse(byIp.retryAfterMs);
  }

  return null;
}

export async function checkTokenAttempt(
  req: Request,
): Promise<NextResponse | null> {
  const ip = getClientKey(req);
  if (!ip) return null;

  const decision = await tokenIpLimiter.check(`ip:${ip}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export async function recordTokenFailure(req: Request) {
  const ip = getClientKey(req);
  if (ip) await tokenIpLimiter.recordFailure(`ip:${ip}`);
}

export async function recordTokenSuccess(req: Request) {
  const ip = getClientKey(req);
  if (!ip) return;

  try {
    await tokenIpLimiter.recordSuccess(`ip:${ip}`);
  } catch (error) {
    logger.warn("rate_limit.clear_failed", {
      bucket: "token",
      message: errorMessage(error),
    });
  }
}

export async function checkGuestFavoriteAllowed(
  req: Request,
): Promise<NextResponse | null> {
  const ip = getClientKey(req);
  if (!ip) return null;

  const decision = await guestFavoriteIpLimiter.consume(`ip:${ip}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

/** 改密时的当前密码校验：按用户限流，防止会话被偷后暴力试密码 */
export async function checkChangePasswordAllowed(
  userId: string,
): Promise<NextResponse | null> {
  const decision = await changePasswordLimiter.check(`user:${userId}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export async function recordChangePasswordFailure(userId: string) {
  await changePasswordLimiter.recordFailure(`user:${userId}`);
}

export async function recordChangePasswordSuccess(userId: string) {
  try {
    await changePasswordLimiter.recordSuccess(`user:${userId}`);
  } catch (error) {
    logger.warn("rate_limit.clear_failed", {
      bucket: "change-password",
      message: errorMessage(error),
    });
  }
}

/** 文章导入：每用户每小时 10 次 */
export async function checkImportAllowed(
  userId: string,
): Promise<NextResponse | null> {
  const decision = await importUserLimiter.consume(`user:${userId}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}
