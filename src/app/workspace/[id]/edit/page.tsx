import { notFound, redirect } from "next/navigation";
import { ThemeEditor } from "@/components/ThemeEditor";
import { getSession } from "@/lib/auth/session";
import { getOwnTheme } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const EDITABLE = new Set(["draft", "rejected"]);

export default async function CreatorEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const session = await getSession();
  if (!session) redirect(`/login?next=/workspace/${id}/edit`);

  const theme = await getOwnTheme(session.user.id, id);
  if (!theme) notFound();

  // 待审核与已发布的主题内容已锁定，不允许直接编辑
  if (!EDITABLE.has(theme.status)) redirect("/workspace");

  return <ThemeEditor mode="edit" themeId={id} scope="creator" />;
}
