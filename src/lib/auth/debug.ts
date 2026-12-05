/**
 * 调试令牌开关。
 *
 * 打开后，注册 / 登录 / 找回密码的响应里会附带完整的验证或重置链接，
 * 方便本地开发和 CI 在没有 SMTP 的情况下跑通完整流程。
 *
 * **双重条件，缺一不可**：
 * 1. `AUTH_DEBUG_TOKENS=1`
 * 2. `APP_ORIGIN` 的主机名是 localhost / 127.0.0.1 / ::1
 *
 * 第二个条件不是多余的：生产部署必然把 APP_ORIGIN 配成公网域名，
 * 所以哪怕有人误把 AUTH_DEBUG_TOKENS 带进生产，链接也不会泄露给
 * 外部请求者——而泄露重置链接等于让人直接接管账号。
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function debugTokensEnabled(): boolean {
  if (process.env.AUTH_DEBUG_TOKENS !== "1") return false;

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
