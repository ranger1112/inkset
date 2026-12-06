import { NextResponse } from "next/server";
import { FailureLimiter, QuotaLimiter } from "@/lib/rate-limit";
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
 * 和 rate-limit.ts 一样是进程内实现：重启清零、多实例不共享。
 * 真正的兜底是数据库唯一约束与令牌单次消费。
 */
const loginIpLimiter = new FailureLimiter({
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

const loginEmailLimiter = new FailureLimiter({
  maxFailures: 5,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

const registerIpLimiter = new QuotaLimiter({
  maxFailures: 5,
  windowMs: 60 * 60_000,
  lockoutMs: 0,
});

const forgotEmailLimiter = new QuotaLimiter({
  maxFailures: 3,
  windowMs: 15 * 60_000,
  lockoutMs: 0,
});

const forgotIpLimiter = new QuotaLimiter({
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 0,
});

const tokenIpLimiter = new FailureLimiter({
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

const guestFavoriteIpLimiter = new QuotaLimiter({
  maxFailures: 30,
  windowMs: 60 * 60_000,
  lockoutMs: 0,
});

const changePasswordLimiter = new FailureLimiter({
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
export function checkLoginAllowed(req: Request, email: string): NextResponse | null {
  const ip = getClientKey(req);
  if (ip) {
    const decision = loginIpLimiter.check(`ip:${ip}`);
    if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  }

  const byEmail = loginEmailLimiter.check(`email:${email}`);
  if (!byEmail.allowed) return rateLimitedResponse(byEmail.retryAfterMs);

  return null;
}

export function recordLoginFailure(req: Request, email: string) {
  const decisions: { allowed: boolean; retryAfterMs: number }[] = [];

  const ip = getClientKey(req);
  if (ip) {
    const decision = loginIpLimiter.recordFailure(`ip:${ip}`);
    if (!decision.allowed) decisions.push(decision);
  }

  const byEmail = loginEmailLimiter.recordFailure(`email:${email}`);
  if (!byEmail.allowed) decisions.push(byEmail);

  return decisions;
}

export function recordLoginSuccess(req: Request, email: string) {
  loginEmailLimiter.recordSuccess(`email:${email}`);
  const ip = getClientKey(req);
  if (ip) loginIpLimiter.recordSuccess(`ip:${ip}`);
}

/** 注册：只有可信 IP 才能按 IP 限流；拿不到就放开（邮箱唯一约束兜底） */
export function checkRegisterAllowed(req: Request): NextResponse | null {
  const ip = getClientKey(req);
  if (!ip) return null;

  const decision = registerIpLimiter.consume(`ip:${ip}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export function checkForgotAllowed(
  req: Request,
  email: string,
): NextResponse | null {
  const byEmail = forgotEmailLimiter.consume(`email:${email}`);
  if (!byEmail.allowed) return rateLimitedResponse(byEmail.retryAfterMs);

  const ip = getClientKey(req);
  if (ip) {
    const byIp = forgotIpLimiter.consume(`ip:${ip}`);
    if (!byIp.allowed) return rateLimitedResponse(byIp.retryAfterMs);
  }

  return null;
}

export function checkTokenAttempt(req: Request): NextResponse | null {
  const ip = getClientKey(req);
  if (!ip) return null;

  const decision = tokenIpLimiter.check(`ip:${ip}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export function recordTokenFailure(req: Request) {
  const ip = getClientKey(req);
  if (ip) tokenIpLimiter.recordFailure(`ip:${ip}`);
}

export function recordTokenSuccess(req: Request) {
  const ip = getClientKey(req);
  if (ip) tokenIpLimiter.recordSuccess(`ip:${ip}`);
}

export function checkGuestFavoriteAllowed(req: Request): NextResponse | null {
  const ip = getClientKey(req);
  if (!ip) return null;

  const decision = guestFavoriteIpLimiter.consume(`ip:${ip}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

/** 改密时的当前密码校验：按用户限流，防止会话被偷后暴力试密码 */
export function checkChangePasswordAllowed(userId: string): NextResponse | null {
  const decision = changePasswordLimiter.check(`user:${userId}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export function recordChangePasswordFailure(userId: string) {
  changePasswordLimiter.recordFailure(`user:${userId}`);
}

export function recordChangePasswordSuccess(userId: string) {
  changePasswordLimiter.recordSuccess(`user:${userId}`);
}

/** 文章导入：每用户每小时 10 次 */
export function checkImportAllowed(userId: string): NextResponse | null {
  const decision = importUserLimiter.consume(`user:${userId}`);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}
