import { isIP } from "node:net";

/**
 * 客户端标识。
 *
 * `x-forwarded-for` 完全由客户端可伪造：`next start` 直接对外时，
 * 任何人不带代理就能每次换一个值来绕过按 IP 的限流。所以只有在
 * **明确声明「我前面有可信反向代理」**时才采信转发头。
 *
 * - `TRUST_PROXY=1`（或 `true`）：采信 `x-forwarded-for` 的第一段，
 *   其次 `x-real-ip`
 * - 未设置：一律用 `x-real-ip`（部分代理会覆盖成真实地址），
 *   否则归入共享的 `"local"` 键
 *
 * 没配代理却想要「按 IP 限流」是矛盾的——宁可所有匿名请求共用
 * 一个桶，也不要用一个能随便伪造的值。
 */
export function getClientKey(req: Request): string {
  if (trustProxy()) {
    const forwarded = req.headers.get("x-forwarded-for");
    const first = forwarded?.split(",")[0]?.trim();
    if (first && isIP(first)) return first;

    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp && isIP(realIp)) return realIp;

    return "local";
  }

  return "local";
}

function trustProxy() {
  const value = process.env.TRUST_PROXY?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}
