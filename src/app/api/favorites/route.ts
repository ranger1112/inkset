import { NextResponse } from "next/server";
import { getSession, readGuestId } from "@/lib/auth/session";
import { listFavoriteThemes, type Actor } from "@/lib/favorites";

export const dynamic = "force-dynamic";

async function resolveActor(): Promise<Actor | null> {
  const session = await getSession();
  if (session) return { kind: "user", userId: session.user.id };

  const guestId = await readGuestId();
  if (guestId) return { kind: "guest", guestId };

  return null;
}

export async function GET() {
  const actor = await resolveActor();
  if (!actor) {
    return NextResponse.json({ themeIds: [], favorites: [] });
  }

  const rows = await listFavoriteThemes(actor);

  return NextResponse.json({
    themeIds: rows.map((row) => row.theme.id),
    favorites: rows.map((row) => ({
      themeId: row.theme.id,
      slug: row.theme.slug,
      name: row.theme.name,
      description: row.theme.description,
      category: row.theme.category,
      tags: row.theme.tags,
      version: row.theme.version,
      ownerType: row.theme.ownerType,
      downloads: row.theme.downloads,
      favorites: row.theme.favorites,
      tokens: row.theme.tokens,
      createdAt: row.createdAt,
    })),
  });
}
