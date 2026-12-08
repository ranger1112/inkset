import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { SLUG_REGEX } from "@/lib/theme-schema";

/**
 * 文章草稿的数据层。
 *
 * 草稿是**内容**：一篇 Markdown 加一个「当前用哪个主题渲染」的 slug。
 * 主题随时可以换，内容不变，所以这里不建主题外键。
 *
 * 路由层不得直接拼 `userId` —— 归属校验全部收在这里，拿不到就是 null，
 * 不泄露「存在但不属于你」。
 */

/** 与 /api/render 的上限保持一致 */
export const MAX_DRAFT_MARKDOWN = 200_000;
export const MAX_DRAFTS_PER_USER = 50;
export const LIST_LIMIT = 50;

/**
 * 请求体上限。
 *
 * 20 万字符在 UTF-8 中文下最多约 600KB，加上 JSON 转义留够余量；
 * 不能沿用 64KB 的主题上限，否则长文会在字符校验前先被 413 拦掉。
 */
export const MAX_DRAFT_BODY_BYTES = 1024 * 1024;

/** 列表里截取多少字符做摘要，避免把整篇 markdown 拉回前端 */
const EXCERPT_CHARS = 200;

export const draftInputSchema = z.object({
  markdown: z
    .string()
    .max(MAX_DRAFT_MARKDOWN, `草稿最长 ${MAX_DRAFT_MARKDOWN} 个字符`),
  themeSlug: z
    .string()
    .trim()
    .regex(SLUG_REGEX, "主题 slug 不合法")
    .min(2)
    .max(60),
});

export const draftCreateSchema = draftInputSchema.extend({
  creationKey: z.string().regex(/^[a-f\d]{32}$/).optional(),
});
export const draftPatchSchema = draftInputSchema.partial().extend({
  baseUpdatedAt: z.iso.datetime().optional(),
});

export type DraftSummary = {
  id: string;
  themeSlug: string;
  excerpt: string;
  chars: number;
  updatedAt: Date;
};

export type DraftRecord = {
  id: string;
  themeSlug: string;
  markdown: string;
  updatedAt: Date;
};

/** 去掉 Markdown 标记，取开头一段做摘要 */
export function excerptOf(markdown: string): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*>[ \t]?/gm, "")
    .replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+/gm, "")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return plain.length > EXCERPT_CHARS
    ? `${plain.slice(0, EXCERPT_CHARS)}…`
    : plain;
}

type DraftListRow = {
  id: string;
  themeSlug: string;
  excerpt: string;
  chars: number;
  updatedAt: Date;
};

/**
 * 列表查询用 `LEFT` + `char_length` 在库里截断：
 * 50 篇 × 200KB 全量拉回来就是 10MB，没必要。
 */
export async function listDrafts(userId: string): Promise<DraftSummary[]> {
  // Prisma 会把 JS number 按 bigint 绑定，`LEFT(text, bigint)` 不存在，
  // 必须显式转成 int
  const rows = await prisma.$queryRaw<DraftListRow[]>`
    SELECT "id",
           "themeSlug",
           LEFT("markdown", ${EXCERPT_CHARS}::int) AS "excerpt",
           char_length("markdown") AS "chars",
           "updatedAt"
    FROM "ArticleDraft"
    WHERE "userId" = ${userId}
    ORDER BY "updatedAt" DESC
    LIMIT ${LIST_LIMIT}
  `;

  return rows.map((row) => ({
    id: row.id,
    themeSlug: row.themeSlug,
    excerpt: excerptOf(row.excerpt),
    chars: Number(row.chars),
    updatedAt: row.updatedAt,
  }));
}

/** 归属校验：不属于当前用户时返回 null，路由据此返回 404 */
export async function getDraft(
  userId: string,
  id: string,
): Promise<DraftRecord | null> {
  const row = await prisma.articleDraft.findFirst({
    where: { id, userId },
    select: { id: true, themeSlug: true, markdown: true, updatedAt: true },
  });
  return row ?? null;
}

export async function countDrafts(userId: string): Promise<number> {
  return prisma.articleDraft.count({ where: { userId } });
}

export async function createDraft(userId: string, input: z.infer<typeof draftCreateSchema>) {
  const { creationKey, ...article } = input;
  // 同一账号、同一篇本地新稿在超时或刷新后重试，仍对应同一个主键。
  const id = creationKey && createHash("sha256").update(`${userId}:${creationKey}`).digest("hex");
  const select = { id: true, updatedAt: true } as const;
  const data = { ...article, userId };
  if ((await countDrafts(userId)) < MAX_DRAFTS_PER_USER) {
    if (!id) return prisma.articleDraft.create({ data, select });
    const [created] = await prisma.articleDraft.createManyAndReturn({
      data: { ...data, id },
      skipDuplicates: true,
      select,
    });
    if (created) return created;
  }
  if (!id) return null;
  const existing = await getDraft(userId, id);
  if (!existing) return null;
  return { id, updatedAt: existing.updatedAt, existing };
}

export async function updateDraft(
  userId: string,
  id: string,
  patch: z.infer<typeof draftPatchSchema>,
) {
  const { baseUpdatedAt, ...data } = patch;
  const base = baseUpdatedAt ? new Date(baseUpdatedAt) : undefined;
  const [updated] = await prisma.articleDraft.updateManyAndReturn({
    where: { id, userId, updatedAt: base },
    // 同一毫秒的连续保存也需要不同的版本号，旧请求才能正确识别冲突。
    data: { ...data, updatedAt: new Date(Math.max(Date.now(), base ? base.getTime() + 1 : 0)) },
    select: { updatedAt: true },
  });
  if (updated) return { ok: true as const, updatedAt: updated.updatedAt };
  const current = await getDraft(userId, id);
  return { ok: false as const, current };
}

export async function deleteDraft(
  userId: string,
  id: string,
): Promise<{ ok: true } | { ok: false }> {
  const deleted = await prisma.articleDraft.deleteMany({ where: { id, userId } });
  return deleted.count > 0 ? { ok: true } : { ok: false };
}
