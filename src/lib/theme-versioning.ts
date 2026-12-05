import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/** 稳定的 JSON 序列化：键排序后再比较，避免键序不同导致误判。 */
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

export type VersionCheck =
  | { ok: true; exists: boolean }
  | { ok: false; error: string };

/** 比较两个 SemVer 字符串：a < b 返回负数，相等返回 0。 */
export function compareSemver(a: string, b: string): number {
  const parse = (value: string) => value.split(".").map((part) => Number(part) || 0);
  const [aMajor, aMinor = 0, aPatch = 0] = parse(a);
  const [bMajor, bMinor = 0, bPatch = 0] = parse(b);
  if (aMajor !== bMajor) return aMajor - bMajor;
  if (aMinor !== bMinor) return aMinor - bMinor;
  return aPatch - bPatch;
}

/**
 * 发布前的版本检查。
 *
 * 草稿阶段版本号只是标签，随便改；只有已经存在版本记录（即发布过）时，
 * 才要求版本号不能回退、同版本内容不能变。
 *
 * - 同版本已存在且内容未变 -> 幂等，允许继续但不新建记录
 * - 同版本已存在但内容变了 -> 拒绝，避免静默覆盖历史
 * - 版本记录里最大版本高于提交版本 -> 拒绝，避免悄悄降级
 */
export async function checkVersionConflict(
  themeId: string,
  version: string,
  tokens: unknown,
): Promise<VersionCheck> {
  const versions = await prisma.themeVersion.findMany({
    where: { themeId },
    select: { version: true, tokens: true },
    orderBy: { createdAt: "asc" },
  });

  if (versions.length === 0) return { ok: true, exists: false };

  const highest = versions.reduce(
    (max, item) => (compareSemver(item.version, max) > 0 ? item.version : max),
    versions[0].version,
  );
  if (compareSemver(version, highest) < 0) {
    return {
      ok: false,
      error: `版本号不能回退：已发布到 ${highest}，提交的是 ${version}`,
    };
  }

  const existing = versions.find((item) => item.version === version);
  if (!existing) return { ok: true, exists: false };

  if (stableStringify(existing.tokens) !== stableStringify(tokens)) {
    return {
      ok: false,
      error: `版本 ${version} 已存在且内容不同，请先升级版本号再发布`,
    };
  }
  return { ok: true, exists: true };
}

export async function recordThemeVersion(
  themeId: string,
  version: string,
  tokens: unknown,
  changelog: string,
) {
  await prisma.themeVersion.create({
    data: {
      themeId,
      version,
      tokens: tokens as Prisma.InputJsonValue,
      changelog,
    },
  });
}
