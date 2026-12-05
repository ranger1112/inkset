import { redirect } from "next/navigation";
import { AccountClient } from "@/components/auth/AccountClient";
import { getSession } from "@/lib/auth/session";
import { listFavoriteThemes, type Actor } from "@/lib/favorites";
import { listVariants } from "@/lib/variants";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "我的账号 · Inkset",
  description: "管理资料、密码、收藏与自己的排版风格。",
};

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/account");

  const actor: Actor = { kind: "user", userId: session.user.id };
  const [favorites, variants] = await Promise.all([
    listFavoriteThemes(actor),
    listVariants(session.user.id),
  ]);

  return (
    <AccountClient
      user={session.user}
      favorites={favorites.map((row) => ({
        slug: row.theme.slug,
        name: row.theme.name,
        description: row.theme.description,
      }))}
      variants={variants.map((row) => ({
        id: row.id,
        name: row.name,
        baseSlug: row.baseSlug,
        updatedAt: row.updatedAt.toISOString(),
      }))}
    />
  );
}
