import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { formatZodError, tokensSchema, type ThemeTokens } from "@/lib/theme-schema";

export const VARIANT_NAME_MAX = 60;

export const variantInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "名字不能为空")
    .max(VARIANT_NAME_MAX, `名字最长 ${VARIANT_NAME_MAX} 个字符`),
  baseSlug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "基础主题 slug 不合法")
    .min(2)
    .max(60),
  tokens: tokensSchema,
});

export type VariantInput = z.infer<typeof variantInputSchema>;

/**
 * 校验 tokens 并返回错误响应。
 *
 * 微调面板的所有输入都必须过这一关：协议只接受结构化写法，
 * 绕过它等于把任意 CSS 注入面重新打开。
 */
export function validateTokens(tokens: unknown): NextResponse | null {
  const parsed = tokensSchema.safeParse(tokens);
  if (parsed.success) return null;
  return NextResponse.json(
    { error: "主题 tokens 不合法", details: formatZodError(parsed.error) },
    { status: 400 },
  );
}

/** 与草稿保持一致的用户配额 */
export const MAX_VARIANTS_PER_USER = 50;
export const VARIANT_LIST_LIMIT = 50;

export async function listVariants(userId: string) {
  return prisma.userVariant.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: VARIANT_LIST_LIMIT,
    select: {
      id: true,
      name: true,
      baseSlug: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function getVariant(userId: string, id: string) {
  return prisma.userVariant.findFirst({
    where: { id, userId },
  });
}

export type CreateVariantResult =
  | { ok: true; id: string }
  | { ok: false; reason: "limit" };

export async function createVariant(
  userId: string,
  input: VariantInput,
): Promise<CreateVariantResult> {
  const total = await prisma.userVariant.count({ where: { userId } });
  if (total >= MAX_VARIANTS_PER_USER) {
    return { ok: false, reason: "limit" };
  }

  const created = await prisma.userVariant.create({
    data: {
      userId,
      name: input.name,
      baseSlug: input.baseSlug,
      tokens: input.tokens as unknown as object,
    },
    select: { id: true },
  });
  return { ok: true, id: created.id };
}

/**
 * 更新自己的 variant。
 *
 * `findFirst({ id, userId })` 先做归属检查再写，不能直接 update——
 * Prisma 的 update 只按主键，不校验 userId。
 */
export async function updateVariant(
  userId: string,
  id: string,
  input: VariantInput,
): Promise<{ ok: true } | { ok: false }> {
  const existing = await prisma.userVariant.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) return { ok: false };

  await prisma.userVariant.update({
    where: { id },
    data: {
      name: input.name,
      baseSlug: input.baseSlug,
      tokens: input.tokens as unknown as object,
    },
  });
  return { ok: true };
}

export async function deleteVariant(
  userId: string,
  id: string,
): Promise<{ ok: true } | { ok: false }> {
  const deleted = await prisma.userVariant.deleteMany({ where: { id, userId } });
  return deleted.count > 0 ? { ok: true } : { ok: false };
}

/** 把 tokens 从 JSON 列安全转成 ThemeTokens；失败返回 null */
export function parseVariantTokens(raw: unknown): ThemeTokens | null {
  const parsed = tokensSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
