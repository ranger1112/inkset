import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * 主题状态机。
 *
 * 创作者只能沿着这几条边移动，管理员走审核侧的另一组边。
 * 集中在这里是为了让所有入口（工作台、审核、管理后台）用同一套
 * 规则，不会出现两条路径对同一个状态理解不一致。
 */
export const CREATOR_TRANSITIONS: Record<string, string[]> = {
  draft: ["pending"],
  rejected: ["draft", "pending"],
  pending: ["draft"], // 提交者可以撤回
  published: [],
  taken_down: [],
};

export const REVIEW_TRANSITIONS: Record<string, string[]> = {
  pending: ["published", "rejected"],
};

export function canTransition(
  table: Record<string, string[]>,
  from: string,
  to: string,
): boolean {
  return table[from]?.includes(to) ?? false;
}

export type WorkspaceTheme = {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: string;
  version: string;
  category: string | null;
  tags: string[];
  license: string;
  price: number;
  currency: string;
  schemaVersion: number;
  tokens: unknown;
  reviewNote: string | null;
  ownerType: string;
  createdAt: Date;
  updatedAt: Date;
};

/** 创作者能看到自己的全部主题，含草稿与被驳回的 */
export async function listOwnThemes(userId: string): Promise<WorkspaceTheme[]> {
  return prisma.theme.findMany({
    where: { ownerId: userId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      status: true,
      version: true,
      category: true,
      tags: true,
      license: true,
      price: true,
      currency: true,
      schemaVersion: true,
      tokens: true,
      reviewNote: true,
      ownerType: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

/** 归属校验：拿不到就是 404，不泄露「存在但不属于你」 */
export async function getOwnTheme(userId: string, id: string) {
  return prisma.theme.findFirst({ where: { id, ownerId: userId } });
}

export async function listPendingThemes() {
  return prisma.theme.findMany({
    where: { status: "pending" },
    orderBy: { updatedAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      status: true,
      version: true,
      category: true,
      tags: true,
      tokens: true,
      ownerType: true,
      reviewNote: true,
      updatedAt: true,
      // 创作者信息只给管理员看
      owner: { select: { name: true, email: true } },
    },
  });
}

export function forbidden(message = "没有权限操作这个主题") {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function badTransition(from: string, to: string) {
  return NextResponse.json(
    { error: `不能从「${from}」直接变成「${to}」` },
    { status: 409 },
  );
}
