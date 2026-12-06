import { redirect } from "next/navigation";
import { DraftsClient } from "@/components/drafts/DraftsClient";
import { getSession } from "@/lib/auth/session";
import { listDrafts } from "@/lib/drafts";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "我的草稿 · Inkset",
  description: "在排版页写下的文章草稿，随时换主题继续写。",
};

export default async function DraftsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/drafts");

  const drafts = await listDrafts(session.user.id);

  // 主题可能已下架或被删，回填名字时用 slug 兜底
  const slugs = [...new Set(drafts.map((draft) => draft.themeSlug))];
  const themes = slugs.length
    ? await prisma.theme.findMany({
        where: { slug: { in: slugs } },
        select: { slug: true, name: true },
      })
    : [];

  const nameBySlug = new Map(themes.map((theme) => [theme.slug, theme.name]));

  return (
    <DraftsClient
      drafts={drafts.map((draft) => ({
        id: draft.id,
        themeSlug: draft.themeSlug,
        themeName: nameBySlug.get(draft.themeSlug) ?? null,
        excerpt: draft.excerpt,
        chars: draft.chars,
        updatedAt: draft.updatedAt.toISOString(),
      }))}
    />
  );
}
