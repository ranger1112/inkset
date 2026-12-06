import { isIP } from "node:net";

/**
 * 可信的客户端 IP；拿不到就返回 null。
 *
 * `x-forwarded-for` 完全由客户端可伪造，所以只有明确声明
 * 「我前面有可信反向代理」（`TRUST_PROXY=1`）时才采信。
 *
 * **返回 null 而不是 "local" 这样的共享哨兵值**：
 * 早期版本把无法识别的请求全归到一个 "local" 桶里，结果任何人
 * 发 10 个错误密码就能把全站登录锁死 15 分钟（共享桶 DoS）。
 * 调用方必须在拿到 null 时**跳过**按 IP 的限流，而不是共用一个桶。
 */
export function getClientKey(req: Request): string | null {
  if (!trustProxy()) return null;

  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first && isIP(first)) return first;

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp)) return realIp;

  return null;
}

/** 是否声明了「前面有可信反向代理」。CSRF 校验也复用这个判断。 */
export function isTrustProxy(): boolean {
  const value = process.env.TRUST_PROXY?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

const trustProxy = isTrustProxy;
