import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

/**
 * 内容安全策略。
 *
 * 预览区依赖大量内联样式，样式源必须允许 `unsafe-inline`；Next 的
 *  hydration/bootstrap 也是内联脚本，在没有 nonce 方案前脚本源同样
 * 需要 `unsafe-inline`。这不是理想终态，但已经能挡住外部脚本注入，
 * 并配合下面的 frame-ancestors / object-src 收窄攻击面。
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https:${isDevelopment ? " http:" : ""}`,
  "font-src 'self' data:",
  `connect-src 'self'${isDevelopment ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "worker-src 'self' blob:",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // 浏览器只在 HTTPS 响应上执行 HSTS；本地 http 开发时会被忽略
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  // 不暴露 X-Powered-By
  poweredByHeader: false,
  cacheComponents: false,
  experimental: {
    // 升级到 16.5.0 时按官方安全升级流程设置，保持后续安全升级提醒开启
    agentUpgrade: "security",
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
