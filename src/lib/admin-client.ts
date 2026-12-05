/**
 * 后台客户端请求封装。
 *
 * 旧版本把 ADMIN_TOKEN 存在 sessionStorage 里随请求头发送；现在
 * 走 cookie 会话（httpOnly，JS 读不到），所以这里只负责两件事：
 * - 默认带 credentials: same-origin
 * - 遇到 401 跳到登录页
 */
export async function adminFetch(input: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const method = (init.method ?? "GET").toUpperCase();

  // 所有写方法都要带 JSON Content-Type 和请求体：
  // 后台路由统一要求 application/json，而 unpublish 这类调用本来
  // 没有 body，不带头会被 415 挡掉。
  if (method !== "GET" && method !== "HEAD" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(input, {
    credentials: "same-origin",
    ...init,
    headers,
    body: init.body ?? (method !== "GET" && method !== "HEAD" ? "{}" : undefined),
  });

  if (response.status === 401 && typeof window !== "undefined") {
    // 这是纯函数、拿不到 router；用 replace 避免登录页进入历史记录
    window.location.replace("/login?next=/admin");
  }

  return response;
}
