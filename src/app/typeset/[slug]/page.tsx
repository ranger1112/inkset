import { notFound } from "next/navigation";
import { TypesetWorkspace } from "@/components/typeset/TypesetWorkspace";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import { parseTokensSafe } from "@/lib/theme-presentation";
import { parseVariantTokens } from "@/lib/variants";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const theme = await prisma.theme.findFirst({
    where: { slug, status: "published" },
    select: { name: true },
  });

  return {
    title: theme ? `排版 · ${theme.name} · Inkset` : "排版 · Inkset",
  };
}

export default async function TypesetPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ variant?: string }>;
}) {
  const { slug } = await params;
  const { variant: variantId } = await searchParams;

  const theme = await prisma.theme.findFirst({
    where: { slug, status: "published" },
    select: { slug: true, name: true, tokens: true },
  });

  if (!theme) notFound();

  const session = await getSession();

  // 带 ?variant=<id> 时预加载用户自己的风格；归属不符就当作没有
  let initialVariant: { id: string; name: string; tokens: ReturnType<typeof parseTokensSafe> } | null =
    null;

  if (variantId && session) {
    const row = await prisma.userVariant.findFirst({
      where: { id: variantId, userId: session.user.id },
      select: { id: true, name: true, tokens: true },
    });

    if (row) {
      const tokens = parseVariantTokens(row.tokens);
      if (tokens) {
        initialVariant = { id: row.id, name: row.name, tokens };
      }
    }
  }

  return (
    <TypesetWorkspace
      theme={{
        slug: theme.slug,
        name: theme.name,
        tokens: parseTokensSafe(theme.tokens),
      }}
      initialMarkdown={SAMPLE_MARKDOWN}
      variant={initialVariant}
      user={session ? { id: session.user.id, name: session.user.name } : null}
    />
  );
}
