"use client";

/**
 * 根布局自身出错时的兜底页面。
 *
 * 这个文件会替换 root layout，拿不到 globals.css / 字体 / 主题变量，
 * 所以只能用内联样式；必须自己渲染 html 和 body。
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest =
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
      ? (error as { digest: string }).digest
      : "";

  return (
    <html lang="zh-CN">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#fbf8f3",
          color: "#161412",
          fontFamily:
            'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
        }}
      >
        <title>出错了 · Inkset</title>
        <main style={{ maxWidth: 560, padding: "48px 24px" }}>
          <p
            style={{
              margin: 0,
              fontSize: 11,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#8a8177",
            }}
          >
            Inkset
          </p>
          <h1
            style={{
              margin: "16px 0 0",
              fontSize: 32,
              lineHeight: 1.15,
              letterSpacing: "-0.02em",
            }}
          >
            服务暂时不可用
          </h1>
          <p style={{ margin: "16px 0 0", fontSize: 14, lineHeight: 1.8, color: "#575049" }}>
            页面在渲染时发生了错误。请稍后重试；如果持续出现，请把下面的编号发给管理员。
          </p>
          {digest ? (
            <p style={{ margin: "12px 0 0", fontSize: 11, color: "#8a8177" }}>
              错误编号 {digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: 28,
              height: 44,
              padding: "0 20px",
              border: "1px solid #161412",
              background: "#d94426",
              color: "#fbf8f3",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            重试
          </button>
        </main>
      </body>
    </html>
  );
}
