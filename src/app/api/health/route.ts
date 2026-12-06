import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * 健康检查：只探测数据库连通性，不返回版本、env 或任何内部信息。
 * 供 Docker healthcheck / 反向代理 / 监控使用。
 */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, db: "up" }, { headers });
  } catch {
    return NextResponse.json(
      { ok: false, db: "down" },
      { status: 503, headers },
    );
  }
}
