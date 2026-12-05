import { NextResponse } from "next/server";
import { getSession, type PublicUser, type SessionInfo } from "./session";

export type GuardResult =
  | { ok: true; session: SessionInfo }
  | { ok: false; response: NextResponse };

/** 需要登录；未登录返回 401 */
export async function requireUser(): Promise<GuardResult> {
  const session = await getSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "请先登录" }, { status: 401 }),
    };
  }
  return { ok: true, session };
}

/**
 * 需要管理员角色。
 *
 * 无会话 401、角色不符 403。所有 /api/admin/* 路由都必须调用它——
 * 布局里的守卫只是入口引导，Next 16 的布局在客户端导航时不重渲染。
 */
export async function requireAdmin(): Promise<GuardResult> {
  const session = await getSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "请先登录" }, { status: 401 }),
    };
  }
  if (session.user.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json({ error: "没有管理员权限" }, { status: 403 }),
    };
  }
  return { ok: true, session };
}

export function publicUser(user: PublicUser) {
  return user;
}
