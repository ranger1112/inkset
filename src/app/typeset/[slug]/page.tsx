import { notFound } from "next/navigation";
import { TypesetWorkspace } from "@/components/typeset/TypesetWorkspace";
import { getSession, readGuestId } from "@/lib/auth/session";
import { getDraft } from "@/lib/drafts";
import { prisma } from "@/lib/prisma";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import { parseTokensSafe } from "@/lib/theme-presentation";
import { parseVariantTokens } from "@/lib/variants";

export const dynamic = "force-dynamic";

/** 主题可以被谁看到：已发布对所有人开放；草稿 / 待审 / 驳回 / 下架只有作者本人和管理员能看 */
function canViewTheme(
  theme: { status: string; ownerId: string },
  viewer: { id: string; role: string } | null,
): boolean {
  if (theme.status === "published") return true;
  if (!viewer) return false;
  return viewer.role === "admin" || viewer.id === theme.ownerId;
}

const THEME_SELECT = {
  id: true,
  slug: true,
  name: true,
  status: true,
  ownerId: true,
  favorites: true,
  tokens: true,
  owner: { select: { name: true, handle: true } },
} as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const theme = await prisma.theme.findUnique({
    where: { slug },
    select: { name: true, status: true },
  });

  return {
    // 草稿 / 待审 / 下架主题的标题不应通过 <title> 泄露给无权查看的人
    title:
      theme?.status === "published"
        ? `排版 · ${theme.name} · Inkset`
        : "排版 · Inkset",
  };
}

export default async function TypesetPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ variant?: string; draft?: string; local?: string; save?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const variantId = typeof query.variant === "string" ? query.variant : null;
  const draftId = typeof query.draft === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(query.draft) ? query.draft : null;
  const localId = typeof query.local === "string" && /^[a-f\d]{32}$/.test(query.local) ? query.local : null;
  // 登录成功后回到本页时自动续上「保存风格」动作。
  const resumeSave = query.save === "1";

  const theme = await prisma.theme.findUnique({
    where: { slug },
    select: THEME_SELECT,
  });

  if (!theme) notFound();

  const session = await getSession();
  const viewer = session ? { id: session.user.id, role: session.user.role } : null;

  // 非发布主题只对作者与管理员开放；其余情况一律当作不存在
  if (!canViewTheme(theme, viewer)) notFound();

  // 收藏态在服务端直出：客户端不再需要额外请求，也不会出现首帧未收藏的闪烁
  let initialFavorited = false;
  if (theme.status === "published") {
    if (session) {
      initialFavorited = Boolean(
        await prisma.favorite.findUnique({
          where: { userId_themeId: { userId: session.user.id, themeId: theme.id } },
          select: { id: true },
        }),
      );
    } else {
      const guestId = await readGuestId();
      if (guestId) {
        initialFavorited = Boolean(
          await prisma.favorite.findUnique({
            where: { guestId_themeId: { guestId, themeId: theme.id } },
            select: { id: true },
          }),
        );
      }
    }
  }

  // 带 ?variant=<id> 时预加载用户自己的风格；归属不符就当作没有
  let initialVariant: {
    id: string;
    name: string;
    tokens: ReturnType<typeof parseTokensSafe>;
  } | null = null;

  if (variantId && session) {
    const row = await prisma.userVariant.findFirst({
      where: { id: variantId, userId: session.user.id },
      select: { id: true, name: true, tokens: true },
    });

    if (row) {
      const tokens = parseVariantTokens(row.tokens);
      if (tokens) {
        initialVariant = { id: row.id, name: row.name, tokens };
      }
    }
  }

  // 带 ?draft=<id> 时载入用户自己的草稿；归属不符就当作没有
  const draft = draftId && session ? await getDraft(session.user.id, draftId) : null;
  const initialDraft = draft ? { ...draft, updatedAt: draft.updatedAt.toISOString() } : null;

  // 主题切换下拉的数据源：只列已发布主题，按名字排序
  const themes = await prisma.theme.findMany({
    where: { status: "published" },
    orderBy: { name: "asc" },
    select: { slug: true, name: true },
  });

  return (
    <TypesetWorkspace
      key={`${session?.user.id ?? "guest"}:${draftId ?? localId ?? "new"}:${theme.slug}`}
      theme={{
        slug: theme.slug,
        name: theme.name,
        status: theme.status,
        ownerName: theme.owner.name,
        ownerHandle: theme.owner.handle,
        favorites: theme.favorites,
        tokens: parseTokensSafe(theme.tokens),
      }}
      themes={themes}
      initialFavorited={initialFavorited}
      initialMarkdown={initialDraft?.markdown ?? SAMPLE_MARKDOWN}
      initialDraft={initialDraft}
      requestedDraftId={draftId}
      localId={localId}
      variant={initialVariant}
      user={session ? { id: session.user.id, name: session.user.name } : null}
      initialSaveOpen={resumeSave}
    />
  );
}
