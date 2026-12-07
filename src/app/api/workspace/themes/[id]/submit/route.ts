import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";
import {
  CREATOR_TRANSITIONS,
  badTransition,
  canTransition,
  getOwnTheme,
} from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * 提交审核：draft / rejected → pending。
 *
 * 提交前用协议完整校验一遍——创作者可能从 JSON 模式塞进不合法的
 * tokens，不能让它们进入审核队列。
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  if (!guard.session.user.emailVerified) {
    return NextResponse.json({ error: "投稿前需要先验证邮箱" }, { status: 403 });
  }

  const { id } = await params;
  const existing = await getOwnTheme(guard.session.user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  if (!canTransition(CREATOR_TRANSITIONS, existing.status, "pending")) {
    return badTransition(existing.status, "pending");
  }

  // 用协议复校验：库里存的 tokens 必须仍然合法
  const parsed = themeInputSchema.safeParse({
    slug: existing.slug,
    name: existing.name,
    description: existing.description,
    platform: existing.platform,
    category: existing.category,
    tags: existing.tags,
    license: existing.license,
    version: existing.version,
    schemaVersion: existing.schemaVersion,
    tokens: existing.tokens,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "主题数据不合法，请先修正", details: formatZodError(parsed.error) },
      { status: 400 },
    );
  }

  // 条件更新：并发撤回 / 重复提交时，只有第一次能把 draft|rejected 推成 pending
  const moved = await prisma.theme.updateMany({
    where: {
      id,
      ownerId: guard.session.user.id,
      status: { in: ["draft", "rejected"] },
    },
    data: { status: "pending" },
  });

  if (moved.count !== 1) {
    return NextResponse.json(
      { error: "主题状态已被改动，请刷新后重试" },
      { status: 409 },
    );
  }

  const updated = await prisma.theme.findUniqueOrThrow({
    where: { id },
    select: { id: true, status: true, updatedAt: true },
  });

  return NextResponse.json({ theme: updated });
}
