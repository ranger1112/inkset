import { ReviewQueue } from "@/components/admin/ReviewQueue";
import { listPendingThemes } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "审核队列 · Inkset",
};

export default async function ReviewPage() {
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
