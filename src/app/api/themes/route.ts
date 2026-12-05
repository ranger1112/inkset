import { NextRequest, NextResponse } from "next/server";
import { listPublishedThemes } from "@/lib/theme-queries";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  try {
    const result = await listPublishedThemes({
      q: searchParams.get("q"),
      tag: searchParams.get("tag"),
      sort: searchParams.get("sort"),
      page: searchParams.get("page"),
      pageSize: searchParams.get("pageSize"),
    });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "数据库不可用" }, { status: 503 });
  }
}
