import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

/** 当前管理员身份。客户端用它判断登录态，脚本用它做健康检查。 */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  return NextResponse.json({
    ok: true,
    role: guard.session.user.role,
    user: guard.session.user,
  });
}
