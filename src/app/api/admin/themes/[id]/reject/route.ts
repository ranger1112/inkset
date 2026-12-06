import { NextResponse } from "next/server";
import { z } from "zod";
import { adminWriteGuard } from "@/lib/admin";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { REVIEW_TRANSITIONS, badTransition, canTransition } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const rejectSchema = z.object({
  note: z.string().trim().min(1, "驳回理由不能为空").max(500, "理由最长 500 字"),
});

/** 审核驳回：pending → rejected，必须填理由 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await adminWriteGuard(req);
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const existing = await prisma.theme.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  if (!canTransition(REVIEW_TRANSITIONS, existing.status, "rejected")) {
    return badTransition(existing.status, "rejected");
  }

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = rejectSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "请填写驳回理由", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // 条件更新：两个管理员同时处理时只有一个能成功
  const moved = await prisma.theme.updateMany({
    where: { id, status: "pending" },
    data: { status: "rejected", reviewNote: parsed.data.note },
  });
  if (moved.count !== 1) {
    return NextResponse.json(
      { error: "主题状态已被其他人改动，请刷新后重试" },
      { status: 409 },
    );
  }

  const theme = await prisma.theme.findUniqueOrThrow({ where: { id } });
  return NextResponse.json({ theme });
}
