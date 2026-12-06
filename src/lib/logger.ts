/**
 * 极简结构化日志。
 *
 * 生产环境只需要能被日志采集器按行解析的 JSON；不引入 pino 之类的依赖，
 * 避免为一个百来行的项目增加打包体积和配置面。
 *
 * 敏感字段按 key 名脱敏（密码、令牌、cookie、SMTP 凭据等），
 * 调用方仍然不要主动把原始令牌塞进 fields。
 */

type LogLevel = "info" | "warn" | "error";
type LogFields = Record<string, unknown>;

const SENSITIVE_KEY = /(password|passwd|secret|token|cookie|authorization|smtp)/i;
const MAX_STRING = 500;

function redact(value: unknown, depth = 0): unknown {
  if (depth > 3) return "[truncated]";
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redact(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redact(item, depth + 1);
    }
    return output;
  }
  if (typeof value === "string" && value.length > MAX_STRING) {
    return `${value.slice(0, MAX_STRING)}…`;
  }
  return value;
}

export function log(level: LogLevel, event: string, fields: LogFields = {}) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(redact(fields) as LogFields),
  };

  // BigInt 不能直接 JSON.stringify；统一转成字符串
  const line = JSON.stringify(payload, (_key, value) =>
    typeof value === "bigint" ? value.toString() : value,
  );

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, fields?: LogFields) => log("info", event, fields),
  warn: (event: string, fields?: LogFields) => log("warn", event, fields),
  error: (event: string, fields?: LogFields) => log("error", event, fields),
};

export function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // 某些驱动错误会把连接串带进 message；统一抹掉密码段
  return message.replace(
    /([a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:)[^@\s/]+@/gi,
    "$1[redacted]@",
  );
}
