import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { checkGuestFavoriteAllowed } from "@/lib/auth/rate-limits";
import {
  GUEST_COOKIE,
  createGuestId,
  getSession,
  guestCookieOptions,
  readGuestId,
} from "@/lib/auth/session";
import { addFavorite, removeFavorite, type Actor } from "@/lib/favorites";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

async function findThemeBySlug(slug: string) {
  return prisma.theme.findFirst({
    where: { slug, status: "published" },
    select: { id: true },
  });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const { slug } = await params;
  const theme = await findThemeBySlug(slug);
  if (!theme) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  const session = await getSession();
  let actor: Actor;
  let newGuestId: string | undefined;

  if (session) {
    actor = { kind: "user", userId: session.user.id };
  } else {
    const limitError = await checkGuestFavoriteAllowed(req);
    if (limitError) return limitError;

    const existing = await readGuestId();
    if (existing) {
      actor = { kind: "guest", guestId: existing };
    } else {
      newGuestId = createGuestId();
      actor = { kind: "guest", guestId: newGuestId };
    }
  }

  const result = await addFavorite(actor, theme.id);

  const response = NextResponse.json({
    favorited: true,
    count: result.count,
    created: result.created,
  });

  if (newGuestId) {
    response.cookies.set(GUEST_COOKIE, newGuestId, guestCookieOptions());
  }

  return response;
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  const { slug } = await params;
  const theme = await findThemeBySlug(slug);
  if (!theme) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  const session = await getSession();
  let actor: Actor | null = null;

  if (session) {
    actor = { kind: "user", userId: session.user.id };
  } else {
    const guestId = await readGuestId();
    if (guestId) actor = { kind: "guest", guestId };
  }

  if (!actor) {
    return NextResponse.json({ favorited: false, count: 0, removed: false });
  }

  const result = await removeFavorite(actor, theme.id);

  return NextResponse.json({
    favorited: false,
    count: result.count,
    removed: result.removed,
  });
}
