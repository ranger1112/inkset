import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { requireUser } from "@/lib/auth/guard";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";
import { listOwnThemes } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  const themes = await listOwnThemes(guard.session.user.id);
  return NextResponse.json({ themes });
}

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  // 投稿要求邮箱已验证
  if (!guard.session.user.emailVerified) {
    return NextResponse.json(
      { error: "投稿前需要先验证邮箱" },
      { status: 403 },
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
    const created = await prisma.$transaction(async (tx) => {
      const record = await tx.theme.create({
        data: {
          slug: theme.slug,
          name: theme.name,
          description: theme.description,
          ownerId: guard.session.user.id,
          ownerType: "community",
          // 创作者建的主题一律从 draft 开始，提交审核再变 pending
          status: "draft",
          platform: theme.platform,
          category: theme.category,
          tags: theme.tags,
          license: theme.license,
          price: 0,
          currency: theme.currency,
          version: theme.version,
          schemaVersion: theme.schemaVersion,
          tokens: theme.tokens as Prisma.InputJsonValue,
        },
      });

      // 首次投稿即把用户提升为 creator
      if (guard.session.user.role === "user") {
        await tx.user.update({
          where: { id: guard.session.user.id },
          data: { role: "creator" },
        });
      }

      return record;
    });

    return NextResponse.json({ theme: created }, { status: 201 });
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
