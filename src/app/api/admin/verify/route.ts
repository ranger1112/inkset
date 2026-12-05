import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const guard = adminGuard(req);
  if (guard) return guard;
  return NextResponse.json({ ok: true });
}
