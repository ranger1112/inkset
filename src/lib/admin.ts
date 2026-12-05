import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { FailureLimiter } from "./rate-limit";

export const ADMIN_TOKEN_HEADER = "x-admin-token";

// 单个客户端：1 分钟内错 10 次锁 60 秒
const CLIENT_LIMIT = {
  maxFailures: 10,
  windowMs: 60_000,
  lockoutMs: 60_000,
};

// 全局兜底：x-forwarded-for 可被伪造，只靠 IP 限流能被绕过；
// 全站 1 分钟内错 60 次同样锁 60 秒，正常使用远达不到这个量。
const GLOBAL_KEY = "__global__";
const GLOBAL_LIMIT = {
  maxFailures: 60,
  windowMs: 60_000,
  lockoutMs: 60_000,
};

const clientLimiter = new FailureLimiter(CLIENT_LIMIT);
const globalLimiter = new FailureLimiter(GLOBAL_LIMIT);

// 摘要后比较：两边固定 32 字节，长度不同也不会抛错，且不泄露 token 长度
export function constantTimeEqual(a: string, b: string) {
  const digestA = createHash("sha256").update(a, "utf8").digest();
  const digestB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

export function getClientKey(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || "local";
}

function rateLimited(retryAfterMs: number) {
  return NextResponse.json(
    { error: "尝试次数过多，请稍后再试" },
    {
      status: 429,
      headers: { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) },
    },
  );
}

export function adminGuard(req: Request) {
  const configured = process.env.ADMIN_TOKEN;
  if (!configured) {
    return NextResponse.json(
      { error: "ADMIN_TOKEN 未配置，写接口已关闭" },
      { status: 503 },
    );
  }

  const clientKey = getClientKey(req);

  const clientCheck = clientLimiter.check(clientKey);
  if (!clientCheck.allowed) return rateLimited(clientCheck.retryAfterMs);
  const globalCheck = globalLimiter.check(GLOBAL_KEY);
  if (!globalCheck.allowed) return rateLimited(globalCheck.retryAfterMs);

  const provided = req.headers.get(ADMIN_TOKEN_HEADER) ?? "";
  // 空 token 不可能正确，直接拒绝且不计数，避免前端漏带 header 时把额度耗光
  if (!provided) {
    return NextResponse.json({ error: "未授权" }, { status: 401 });
  }

  if (!constantTimeEqual(provided, configured)) {
    const clientDecision = clientLimiter.recordFailure(clientKey);
    const globalDecision = globalLimiter.recordFailure(GLOBAL_KEY);
    if (!clientDecision.allowed) return rateLimited(clientDecision.retryAfterMs);
    if (!globalDecision.allowed) return rateLimited(globalDecision.retryAfterMs);
    return NextResponse.json({ error: "未授权" }, { status: 401 });
  }

  clientLimiter.recordSuccess(clientKey);
  return null;
}
