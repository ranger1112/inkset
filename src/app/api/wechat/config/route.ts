import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/guard";
import { getWeChatConfig, publicWeChatConfig } from "@/lib/wechat/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;
  const config = getWeChatConfig();
  return NextResponse.json(publicWeChatConfig(config, guard.session.user.id));
}
