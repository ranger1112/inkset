import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * 后台入口守卫。
 *
 * 只负责把未登录 / 非管理员挡在门外——Next 16 的布局在客户端导航
 * 时不会重渲染，所以它不是安全边界。真正的拦截在每个
 * /api/admin/* 路由里的 requireAdmin()。
 */
export default async function AdminLayout({
  children,
}: LayoutProps<"/admin">) {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin");
  if (session.user.role !== "admin") redirect("/");

  return children;
}
