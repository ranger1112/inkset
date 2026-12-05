/**
 * 调试令牌开关。
 *
 * 打开后，注册 / 登录 / 找回密码的响应里会附带完整的验证或重置链接，
 * 方便本地开发和 CI 在没有 SMTP 的情况下跑通完整流程。
 *
 * **生产环境硬关闭**。`next start` 就是 NODE_ENV=production，CI 也用它，
 * 所以 CI 需要一条显式的豁免通道：
 *
 * ```
 * AUTH_DEBUG_TOKENS=1           # 显式开启
 * CI_ALLOW_DEBUG_TOKENS=1       # 允许在生产构建里开启（只给 CI 用）
 * APP_ORIGIN=http://127.0.0.1…  # 必须是本地地址
 * ```
 *
 * 三个条件缺一不可。第三个不是多余的：有人可能在 staging 里保留着
 * localhost 的 APP_ORIGIN 并误开开关。三个一起，任何真实的公网部署
 * 都拿不到链接——泄露重置链接等于让人直接接管账号。
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function debugTokensEnabled(): boolean {
  if (process.env.AUTH_DEBUG_TOKENS !== "1") return false;

  const isProduction = process.env.NODE_ENV === "production";
  const allowedInProduction = process.env.CI_ALLOW_DEBUG_TOKENS === "1";
  if (isProduction && !allowedInProduction) return false;

  const origin = process.env.APP_ORIGIN ?? "";
  try {
    const { hostname } = new URL(origin);
    return LOCAL_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

/** 只在调试开关打开时把链接塞进响应，否则返回 undefined */
export function debugUrl(url: string): string | undefined {
  return debugTokensEnabled() ? url : undefined;
}
