import { NextResponse } from "next/server";
import { requireJsonContentType, sameOriginError } from "@/lib/auth/csrf";
import { SESSION_COOKIE, destroyCurrentSession, sessionCookieOptions } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const originError = sameOriginError(req.headers);
  if (originError) return originError;

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) return contentTypeError;

  await destroyCurrentSession();

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", {
    ...sessionCookieOptions(),
    maxAge: 0,
  });
  return response;
}
