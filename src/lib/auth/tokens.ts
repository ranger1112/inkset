import { createHash, randomBytes } from "node:crypto";

/** 32 字节 base64url 正好 43 个字符 */
export const OPAQUE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function createOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}
