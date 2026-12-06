import type { Instrumentation } from "next";
import { logger, errorMessage } from "@/lib/logger";

/**
 * 服务启动时做一次部署自检，把「配置错了但还能跑」的情况写进日志：
 * 这些问题不会让进程崩溃，但会让限流 / 邮件 / cookie 悄悄失效。
 *
 * instrumentation 会同时被打进 Node 与 Edge 两份包。`rate-limit` 依赖
 * `node:crypto`（共享限流的 key 摘要），所以只能在确认跑在 Node 运行时
 * 之后动态导入——静态导入会让 Edge 包报 "Node.js module is loaded"。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production") return;

  const { rateLimitStoreMode } = await import("@/lib/rate-limit");

  if (rateLimitStoreMode() === "memory") {
    logger.warn("deployment.rate_limit_store_memory", {
      hint: "生产环境应设置 RATE_LIMIT_STORE=postgres，否则多实例限流不共享",
    });
  }

  if (!process.env.TRUST_PROXY) {
    logger.warn("deployment.trust_proxy_unset", {
      hint: "未声明可信反向代理：按 IP 的限流维度会被跳过，公网部署请配 TRUST_PROXY=1",
    });
  }

  if (!process.env.SMTP_URL) {
    logger.warn("deployment.smtp_missing", {
      hint: "未配置 SMTP_URL：注册与找回密码将不可用",
    });
  }

  const origin = process.env.APP_ORIGIN ?? "";
  if (!origin.startsWith("https://")) {
    logger.warn("deployment.app_origin_not_https", {
      origin,
      hint: "APP_ORIGIN 不是 https：会话 cookie 不会带 Secure 标记",
    });
  }

  if (
    process.env.AUTH_DEBUG_TOKENS === "1" ||
    process.env.CI_ALLOW_DEBUG_TOKENS === "1"
  ) {
    logger.warn("deployment.debug_tokens_requested", {
      hint: "生产环境调试令牌需要三个条件同时满足；不要在公网部署里设置这些变量",
    });
  }
}

/** 服务端未捕获错误：只记路径（去掉 query，避免令牌进日志），不记 headers */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const digest =
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
      ? (error as { digest: string }).digest
      : undefined;

  logger.error("request.error", {
    message: errorMessage(error),
    digest,
    path: request.path.split("?")[0],
    method: request.method,
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
