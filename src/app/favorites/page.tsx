import Link from "next/link";
import { ThemeCard } from "@/components/ThemeCard";
import { getSession, readGuestId } from "@/lib/auth/session";
import { listFavoriteThemes, type Actor } from "@/lib/favorites";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "我的收藏 · Inkset",
  description: "收藏过的公众号排版主题。",
};

export default async function FavoritesPage() {
  const session = await getSession();
  let actor: Actor | null = null;

  if (session) {
    actor = { kind: "user", userId: session.user.id };
  } else {
    const guestId = await readGuestId();
    if (guestId) actor = { kind: "guest", guestId };
  }

  const rows = actor ? await listFavoriteThemes(actor) : [];
  const themes = rows.map((row) => row.theme);

  return (
    <div className="w-full px-6 pb-20 pt-10 sm:px-10 lg:px-16">
      <header className="border-b-2 border-rule pb-8">
        <div className="flex items-center gap-3">
          <span className="eyebrow">Favorites · 收藏</span>
          <span className="h-px flex-1 bg-line" />
          <span className="eyebrow">{themes.length} 项</span>
        </div>
        <h1 className="display mt-6 text-[clamp(2rem,6vw,3.2rem)] font-bold leading-[1.1] tracking-tight">
          收藏的主题
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-7 text-ink-soft">
          {session
            ? "登录状态下收藏的主题。在主题排版页顶栏点击心形图标即可加入。"
            : "这台设备上收藏的主题。登录后会自动并入你的账号。"}
        </p>
      </header>

      {themes.length === 0 ? (
        <div className="mt-10 border border-dashed border-line-strong px-6 py-16 text-center">
          <p className="display text-xl font-bold">还没有收藏</p>
          <p className="mt-2 text-sm text-muted">
            去{" "}
            <Link href="/" className="text-accent underline underline-offset-4">
              画廊
            </Link>{" "}
            挑一套顺眼的主题。
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {themes.map((theme, index) => (
            <ThemeCard
              key={theme.id}
              theme={theme}
              catalog={`No. ${String(index + 1).padStart(2, "0")}`}
            />
          ))}
        </div>
      )}

      {!session ? (
        <p className="mt-12 border-t border-line pt-4 text-xs leading-5 text-muted">
          想跨设备保留收藏？{" "}
          <Link href="/login?next=/favorites" className="text-accent underline underline-offset-4">
            登录
          </Link>
        </p>
      ) : null}
    </div>
  );
}
