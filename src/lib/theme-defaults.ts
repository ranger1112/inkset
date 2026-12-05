import type { ThemeTokens } from "./theme-schema";

/**
 * 一套最小的默认 tokens。
 *
 * 供展示层在「DB 里的 tokens 不符合当前 schema」时回退使用，
 * 以及编辑器新建主题时的初始值。刻意不引用 seedThemes，
 * 避免把整套种子数据打进客户端 bundle。
 */
export const SAMPLE_TOKENS: ThemeTokens = {
  page: {
    background: "#ffffff",
    color: "#333333",
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
    fontSize: "16px",
    lineHeight: "1.8",
    padding: "24px 16px",
  },
  headings: {
    h1: { fontSize: "28px", fontWeight: "700", color: "#111111", lineHeight: "1.4", margin: "0 0 24px" },
    h2: { fontSize: "22px", fontWeight: "700", color: "#111111", lineHeight: "1.5", margin: "32px 0 16px" },
    h3: { fontSize: "18px", fontWeight: "700", color: "#111111", lineHeight: "1.6", margin: "24px 0 12px" },
    h4: { fontSize: "16px", fontWeight: "700", color: "#111111", lineHeight: "1.6", margin: "20px 0 10px" },
    h5: { fontSize: "15px", fontWeight: "700", color: "#111111", lineHeight: "1.6", margin: "18px 0 8px" },
    h6: { fontSize: "14px", fontWeight: "700", color: "#666666", lineHeight: "1.6", margin: "16px 0 8px" },
  },
  paragraph: { margin: "0 0 16px", fontSize: "16px", lineHeight: "1.8", color: "#333333" },
  link: { color: "#1f4f49", textDecoration: "none", borderBottom: "1px dashed #9cc" },
  linkUrl: { fontSize: "12px", color: "#999999", wordBreak: "break-all" },
  strong: { fontWeight: "700", color: "#111111" },
  em: { fontStyle: "italic" },
  del: { color: "#999999" },
  inlineCode: {
    background: "#f2f0ec",
    color: "#b4552d",
    fontSize: "14px",
    padding: "2px 6px",
    borderRadius: "3px",
    fontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
  },
  codeBlock: {
    background: "#f2f0ec",
    color: "#333333",
    fontSize: "13px",
    lineHeight: "1.7",
    padding: "14px 16px",
    borderRadius: "6px",
    fontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
  },
  codeLang: { fontSize: "11px", color: "#8a8378", marginBottom: "6px", letterSpacing: "0.5px" },
  blockquote: {
    background: "#f5f2ed",
    color: "#6b645c",
    borderLeft: "3px solid #d8d2c8",
    padding: "12px 16px",
    margin: "20px 0",
    borderRadius: "0 4px 4px 0",
  },
  list: { paddingLeft: "24px", margin: "0 0 18px" },
  listItem: { margin: "8px 0", lineHeight: "1.8" },
  table: {
    borderColor: "#e5e0d8",
    headerBackground: "#f2f0ec",
    cellPadding: "8px 10px",
    fontSize: "14px",
    color: "#333333",
  },
  hr: { borderTop: "1px solid #e5e0d8", margin: "28px 0" },
  image: { maxWidth: "100%", borderRadius: "4px", display: "block", margin: "16px auto" },
  checkbox: { color: "#1f4f49", fontWeight: "700" },
};
