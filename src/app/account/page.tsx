import { redirect } from "next/navigation";
import { AccountClient } from "@/components/auth/AccountClient";
import { getSession } from "@/lib/auth/session";
import { listFavoriteThemes, type Actor } from "@/lib/favorites";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "我的账号 · Inkset",
  description: "管理资料、密码和收藏的主题。",
};

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/account");

  const actor: Actor = { kind: "user", userId: session.user.id };
  const favorites = await listFavoriteThemes(actor);

  return (
    <AccountClient
      user={session.user}
      favorites={favorites.map((row) => ({
        slug: row.theme.slug,
        name: row.theme.name,
        description: row.theme.description,
      }))}
    />
  );
}
