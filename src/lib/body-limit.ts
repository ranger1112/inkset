/**
 * 按字节上限流式读取请求体。
 *
 * `Content-Length` 可以缺失（chunked 传输）或撒谎，所以不能只信头；
 * 必须在读流的过程中计数，超限立刻 cancel，避免把超大 body 整个读进内存。
 *
 * 返回 null 表示超限；返回空 Uint8Array 表示没有 body。
 */
export async function readStreamWithLimit(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<Uint8Array | null> {
  if (!body) return new Uint8Array(0);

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
        return null;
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
