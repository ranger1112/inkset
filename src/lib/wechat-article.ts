const ALLOWED_HOSTS = new Set(["mp.weixin.qq.com"]);
// 微信文章常带内联脚本和 base64 资源，3-5MB 很常见；8MB 是安全上限
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 3;

/** 剥掉对样式抽取无用的部分，显著缩小解析体积。 */
function stripNoise(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
}

export type FetchArticleResult =
  | { ok: true; url: string; html: string }
  | { ok: false; status: number; error: string };

class BodyTooLargeError extends Error {}

/** 边读边计数，超过上限立刻取消连接，避免无 Content-Length 的响应打爆内存 */
async function readBodyWithLimit(response: Response, maxBytes: number): Promise<Uint8Array> {
  const body = response.body;
  if (!body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) throw new BodyTooLargeError();
    return buffer;
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new BodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function parseWechatUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) return null;
  // 非标准端口多半是探测内网服务的花样，一律拒绝
  if (url.port !== "") return null;
  return url;
}

/**
 * 抓取公众号文章 HTML。
 *
 * SSRF 防护：只允许 mp.weixin.qq.com，禁用重定向跳转到其他域名，
 * 限制响应体积和耗时，不携带任何凭据。
 */
export async function fetchWechatArticle(rawUrl: string): Promise<FetchArticleResult> {
  const initial = parseWechatUrl(rawUrl);
  if (!initial) {
    return {
      ok: false,
      status: 400,
      error: "只支持 mp.weixin.qq.com 的文章链接",
    };
  }

  let current: URL = initial;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          // 微信会按浏览器 UA 返回正文；不使用任何用户身份信息
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
          accept: "text/html,application/xhtml+xml",
          "accept-language": "zh-CN,zh;q=0.9",
        },
      });
    } catch (error) {
      clearTimeout(timer);
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: aborted ? 504 : 502,
        error: aborted ? "抓取超时，请稍后重试" : "抓取文章失败",
      };
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      const next: URL | null = location
        ? parseWechatUrl(new URL(location, current).toString())
        : null;
      if (!next) {
        return { ok: false, status: 502, error: "文章发生了跳转，且目标不在允许范围内" };
      }
      current = next;
      continue;
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status === 404 ? 404 : 502,
        error:
          response.status === 404
            ? "文章不存在或已被删除"
            : `抓取失败（HTTP ${response.status}）`,
      };
    }

    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (declaredLength > MAX_BYTES) {
      return { ok: false, status: 413, error: "文章页面过大，拒绝解析" };
    }

    // 流式读取并在超限时立刻断开：没有 Content-Length 的 chunked
    // 响应无法提前拒绝，整包读完再判断会让内存先被打满。
    let buffer: Uint8Array;
    try {
      buffer = await readBodyWithLimit(response, MAX_BYTES);
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return { ok: false, status: 413, error: "文章页面过大，拒绝解析" };
      }
      return { ok: false, status: 502, error: "读取文章内容失败" };
    }

    const decoded = new TextDecoder("utf-8").decode(buffer);
    if (!decoded.includes("js_content") && !decoded.includes("rich_media_content")) {
      return {
        ok: false,
        status: 422,
        error: "页面里没有找到公众号正文，可能不是文章页或被风控拦截",
      };
    }

    return { ok: true, url: current.toString(), html: stripNoise(decoded) };
  }

  return { ok: false, status: 502, error: "跳转次数过多" };
}
