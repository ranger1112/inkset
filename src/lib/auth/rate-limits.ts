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

const registerLimiter = new QuotaLimiter({
  maxFailures: 5,
  windowMs: 60 * 60_000,
  lockoutMs: 0,
});

const forgotLimiter = new QuotaLimiter({
  maxFailures: 3,
  windowMs: 15 * 60_000,
  lockoutMs: 0,
});

const forgotIpLimiter = new QuotaLimiter({
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 0,
});

const tokenLimiter = new FailureLimiter({
  maxFailures: 10,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});

const guestFavoriteLimiter = new QuotaLimiter({
  maxFailures: 30,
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

/** 登录前检查：IP 与邮箱两个维度都不能被锁 */
export function checkLoginAllowed(req: Request, email: string): NextResponse | null {
  const ipKey = `ip:${getClientKey(req)}`;
  const emailKey = `email:${email}`;

  const ip = loginIpLimiter.check(ipKey);
  if (!ip.allowed) return rateLimitedResponse(ip.retryAfterMs);

  const byEmail = loginEmailLimiter.check(emailKey);
  if (!byEmail.allowed) return rateLimitedResponse(byEmail.retryAfterMs);

  return null;
}

export function recordLoginFailure(req: Request, email: string) {
  const ip = loginIpLimiter.recordFailure(`ip:${getClientKey(req)}`);
  const byEmail = loginEmailLimiter.recordFailure(`email:${email}`);
  return { ipAllowed: ip.allowed, emailAllowed: byEmail.allowed, decisions: [ip, byEmail] };
}

export function recordLoginSuccess(req: Request, email: string) {
  loginEmailLimiter.recordSuccess(`email:${email}`);
  loginIpLimiter.recordSuccess(`ip:${getClientKey(req)}`);
}

export function checkRegisterAllowed(req: Request): NextResponse | null {
  const key = `ip:${getClientKey(req)}`;
  const decision = registerLimiter.consume(key);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export function checkForgotAllowed(
  req: Request,
  email: string,
): NextResponse | null {
  const ipKey = `ip:${getClientKey(req)}`;
  const emailKey = `email:${email}`;

  const byEmail = forgotLimiter.consume(emailKey);
  if (!byEmail.allowed) return rateLimitedResponse(byEmail.retryAfterMs);

  const byIp = forgotIpLimiter.consume(ipKey);
  if (!byIp.allowed) return rateLimitedResponse(byIp.retryAfterMs);

  return null;
}

export function checkTokenAttempt(req: Request): NextResponse | null {
  const key = `ip:${getClientKey(req)}`;
  const decision = tokenLimiter.check(key);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}

export function recordTokenFailure(req: Request) {
  tokenLimiter.recordFailure(`ip:${getClientKey(req)}`);
}

export function recordTokenSuccess(req: Request) {
  tokenLimiter.recordSuccess(`ip:${getClientKey(req)}`);
}

export function checkGuestFavoriteAllowed(req: Request): NextResponse | null {
  const key = `ip:${getClientKey(req)}`;
  const decision = guestFavoriteLimiter.consume(key);
  if (!decision.allowed) return rateLimitedResponse(decision.retryAfterMs);
  return null;
}
