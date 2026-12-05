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
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(input, {
    credentials: "same-origin",
    ...init,
    headers,
  });

  if (response.status === 401 && typeof window !== "undefined") {
    // 这是纯函数、拿不到 router；用 replace 避免登录页进入历史记录
    window.location.replace("/login?next=/admin");
  }

  return response;
}
