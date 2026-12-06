import { NextResponse } from "next/server";
import { isTrustProxy } from "@/lib/request-identity";

/**
 * 写接口的同源校验。
 *
 * SameSite=Lax 已经挡住跨站 POST，这里是纵深防御：
 * - `Sec-Fetch-Site: cross-site` 直接拒绝
 * - `Origin: null`（沙箱 iframe / data: URL）拒绝
 * - 有 Origin 时必须与 Host 同源
 * - 没有 Origin（curl / e2e 脚本）放行，因为浏览器写请求一定会带
 *
 * 另外所有写接口还要求 Content-Type: application/json——
 * 跨域表单无法在不触发预检的情况下设置它。
 */
export function sameOriginError(headers: Headers): NextResponse | null {
  if (headers.get("sec-fetch-site") === "cross-site") {
    return deny();
  }

  const origin = headers.get("origin");
  if (!origin) return null;
  if (origin === "null") return deny();

  // 与 request-identity 保持一致：只有声明了可信反代才采信 x-forwarded-host。
  // 否则攻击者可以自己带一个 x-forwarded-host 来伪造「同源」。
  const forwardedHost = isTrustProxy() ? headers.get("x-forwarded-host") : null;
  const host = forwardedHost ?? headers.get("host");
  if (!host) return deny();

  try {
    return new URL(origin).host === host ? null : deny();
  } catch {
    return deny();
  }
}

function deny() {
  return NextResponse.json({ error: "跨站请求被拒绝" }, { status: 403 });
}

/** 写接口统一要求 JSON 请求体 */
export function requireJsonContentType(headers: Headers): NextResponse | null {
  const contentType = headers.get("content-type") ?? "";
  if (contentType.toLowerCase().includes("application/json")) return null;
  return NextResponse.json(
    { error: "请求体必须是 application/json" },
    { status: 415 },
  );
}
