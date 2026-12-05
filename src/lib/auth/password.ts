import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

/**
 * scrypt 基准参数。
 *
 * 注意 `maxmem`：Node 默认只给 32MB，而 N=32768 需要约 32MB 以上，
 * 不显式放宽会直接抛 ERR_CRYPTO_INVALID_SCRYPT_PARAMS。
 * 实测本机 N=32768 + maxmem=64MB 约 58ms。
 */
const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

/** 自描述格式：scrypt$<N>$<r>$<p>$<salt_b64>$<hash_b64> */
function format(stored: { N: number; r: number; p: number; salt: Buffer; hash: Buffer }) {
  return [
    "scrypt",
    stored.N,
    stored.r,
    stored.p,
    stored.salt.toString("base64"),
    stored.hash.toString("base64"),
  ].join("$");
}

function parse(stored: string) {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [, rawN, rawR, rawP, rawSalt, rawHash] = parts;
  const N = Number(rawN);
  const r = Number(rawR);
  const p = Number(rawP);
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return null;
  if (N <= 0 || r <= 0 || p <= 0) return null;
  try {
    return {
      N,
      r,
      p,
      salt: Buffer.from(rawSalt, "base64"),
      hash: Buffer.from(rawHash, "base64"),
    };
  } catch {
    return null;
  }
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const hash = await scrypt(plain, salt, KEY_LENGTH, PARAMS);
  return format({ ...PARAMS, salt, hash });
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;
  if (parsed.hash.length === 0) return false;

  let candidate: Buffer;
  try {
    candidate = await scrypt(plain, parsed.salt, parsed.hash.length, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      // 用历史参数反推所需内存，避免旧的低参数记录验证失败
      maxmem: Math.max(PARAMS.maxmem, 256 * parsed.N * parsed.r),
    });
  } catch {
    return false;
  }

  if (candidate.length !== parsed.hash.length) return false;
  return timingSafeEqual(candidate, parsed.hash);
}

/** 存储参数低于当前基准时返回 true，登录成功后可以静默升级 */
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  if (!parsed) return true;
  return parsed.N < PARAMS.N || parsed.r < PARAMS.r || parsed.p < PARAMS.p;
}

/** 用于「用户不存在」时也跑一次同等耗时的验证，避免时间侧信道 */
export const DUMMY_PASSWORD_HASH =
  "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" +
  createHash("sha256").update("inkset-dummy").digest("base64");
