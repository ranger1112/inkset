import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const theme = await prisma.theme.findFirst({
    where: { slug, status: "published" },
  });

  if (!theme) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  await prisma.theme.update({
    where: { id: theme.id },
    data: { downloads: { increment: 1 } },
  });

  const payload = {
    schemaVersion: theme.schemaVersion,
    slug: theme.slug,
    name: theme.name,
    description: theme.description,
    platform: theme.platform,
    category: theme.category,
    tags: theme.tags,
    license: theme.license,
    version: theme.version,
    price: theme.price,
    currency: theme.currency,
    tokens: theme.tokens,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${theme.slug}.json"`,
    },
  });
}
