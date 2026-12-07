import { redirect } from "next/navigation";
import { ReviewQueue } from "@/components/admin/ReviewQueue";
import { getSession } from "@/lib/auth/session";
import { listPendingThemes } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "审核队列 · Inkset",
};

export default async function ReviewPage() {
  // layout 里的守卫不能当安全边界：Next 16 的布局在客户端导航时不重渲染，
  // 直接 router.push 到这里会绕过 /admin/layout.tsx。页面自己必须再查一次，
  // 否则会把待审主题和作者邮箱发给非管理员。
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/review");
  if (session.user.role !== "admin") redirect("/");

  const themes = await listPendingThemes();

  return (
    <ReviewQueue
      themes={themes.map((theme) => ({
        id: theme.id,
        slug: theme.slug,
        name: theme.name,
        description: theme.description,
        version: theme.version,
        category: theme.category,
        tags: theme.tags,
        tokens: theme.tokens,
        author: theme.owner.name,
        authorEmail: theme.owner.email,
        submittedAt: theme.updatedAt.toISOString(),
      }))}
    />
  );
}
