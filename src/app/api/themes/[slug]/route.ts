import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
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

  return NextResponse.json({ theme });
}
