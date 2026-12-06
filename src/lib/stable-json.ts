/**
 * 稳定的 JSON 序列化：键排序后再比较，避免键序不同导致误判。
 *
 * 纯函数，客户端也能用——`theme-versioning.ts` 会从这里再导出，
 * 服务端那份逻辑不用改。
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
  return `{${entries.join(",")}}`;
}
