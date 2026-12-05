import { createHash, timingSafeEqual } from "node:crypto";

// 摘要后比较：两边固定 32 字节，长度不同也不会抛错，且不泄露长度
export function constantTimeEqual(a: string, b: string) {
  const digestA = createHash("sha256").update(a, "utf8").digest();
  const digestB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}
