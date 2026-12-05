import type { NextResponse } from "next/server";
import { requireAdmin } from "./auth/guard";

export { requireAdmin };

/**
 * 后台鉴权入口。
 *
 * 旧版本用共享的 ADMIN_TOKEN 请求头，现已整体换成角色登录
 * （role === "admin"）。保留这个薄封装是为了让所有 admin 路由的
 * 调用形态保持一致，内部行为见 auth/guard.ts。
 *
 * 注意：布局里的守卫只是入口引导，Next 16 的布局在客户端导航时
 * 不会重渲染，所以每个 /api/admin/* 路由都必须自己调用它。
 */
export async function adminGuard(): Promise<NextResponse | null> {
  const guard = await requireAdmin();
  return guard.ok ? null : guard.response;
}
