import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";
import { getOwnTheme } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/** 只有草稿和被驳回的主题可以编辑——待审与已发布都锁内容 */
const EDITABLE = new Set(["draft", "rejected"]);

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const theme = await getOwnTheme(guard.session.user.id, id);
  if (!theme) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  return NextResponse.json({ theme });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const existing = await getOwnTheme(guard.session.user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  if (!EDITABLE.has(existing.status)) {
    return NextResponse.json(
      { error: "待审核或已发布的主题不能直接编辑，请先撤回成草稿" },
      { status: 409 },
    );
  }

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = themeInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "主题数据不合法", details: formatZodError(parsed.error) },
      { status: 400 },
    );
  }

  const theme = parsed.data;

  try {
    // 条件更新：上面的 canTransition 只是内存判断，读与写之间如果被并发
    // 提交成 pending，无条件 update 会把已锁定的主题内容覆盖掉。
    const moved = await prisma.theme.updateMany({
      where: {
        id,
        ownerId: guard.session.user.id,
        status: { in: ["draft", "rejected"] },
      },
      data: {
        slug: theme.slug,
        name: theme.name,
        description: theme.description,
        platform: theme.platform,
        category: theme.category,
        tags: theme.tags,
        license: theme.license,
        currency: theme.currency,
        version: theme.version,
        schemaVersion: theme.schemaVersion,
        tokens: theme.tokens as Prisma.InputJsonValue,
        // 改回草稿后，之前的驳回意见清掉
        reviewNote: null,
      },
    });

    if (moved.count !== 1) {
      return NextResponse.json(
        { error: "主题状态已被改动，请刷新后重试" },
        { status: 409 },
      );
    }

    const updated = await prisma.theme.findUniqueOrThrow({ where: { id } });
    return NextResponse.json({ theme: updated });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json({ error: "这个 slug 已经被占用了" }, { status: 409 });
    }
    throw error;
  }
}
