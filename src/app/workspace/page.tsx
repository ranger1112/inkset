import { redirect } from "next/navigation";
import { WorkspaceClient } from "@/components/workspace/WorkspaceClient";
import { getSession } from "@/lib/auth/session";
import { listOwnThemes } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "我的投稿 · Inkset",
  description: "管理自己投稿的主题，提交审核或查看驳回理由。",
};

export default async function WorkspacePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/workspace");

  const themes = await listOwnThemes(session.user.id);

  return (
    <WorkspaceClient
      themes={themes.map((theme) => ({
        id: theme.id,
        slug: theme.slug,
        name: theme.name,
        description: theme.description,
        status: theme.status,
        version: theme.version,
        category: theme.category,
        tags: theme.tags,
        reviewNote: theme.reviewNote,
        updatedAt: theme.updatedAt.toISOString(),
      }))}
      emailVerified={session.user.emailVerified}
    />
  );
}
