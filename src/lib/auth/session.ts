import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { OPAQUE_TOKEN_RE, createOpaqueToken, sha256 } from "./tokens";

export const SESSION_COOKIE = "inkset_session";
export const GUEST_COOKIE = "inkset_guest";

/** 绝对 30 天，不做滑动续期 */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const GUEST_TTL_MS = 180 * 24 * 60 * 60 * 1000;

/** 每个用户最多保留的并发会话数 */
const MAX_SESSIONS_PER_USER = 10;

export type PublicUser = {
  id: string;
  email: string | null;
  name: string;
  avatar: string | null;
  role: string;
  emailVerified: boolean;
};

export type SessionInfo = {
  sessionId: string;
  user: PublicUser;
};

function toPublicUser(row: {
  id: string;
  email: string | null;
  name: string;
  avatar: string | null;
  role: string;
  emailVerifiedAt: Date | null;
}): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatar: row.avatar,
    role: row.role,
    emailVerified: row.emailVerifiedAt !== null,
  };
}

/**
 * 读取当前会话。只读，不写库。
 *
 * 格式不符的令牌直接返回 null，省掉一次数据库往返。
 */
export async function getSession(): Promise<SessionInfo | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  if (!raw || !OPAQUE_TOKEN_RE.test(raw)) return null;

  const row = await prisma.session.findUnique({
    where: { tokenHash: sha256(raw) },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          avatar: true,
          role: true,
          emailVerifiedAt: true,
        },
      },
    },
  });

  if (!row) return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;

  return { sessionId: row.id, user: toPublicUser(row.user) };
}

/**
 * 建立会话并返回需要写入的 cookie 值。
 *
 * 由调用方把返回值写到 NextResponse.cookies 上——Server Component
 * 里不能写 cookie，只有路由和 Server Function 可以。
 */
export async function createSession(
  userId: string,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  // 顺手清理该用户已过期的会话，避免表无限增长
  await prisma.session.deleteMany({
    where: { userId, expiresAt: { lte: new Date() } },
  });

  const created = await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      expiresAt,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    },
    select: { id: true },
  });

  await capSessions(userId, created.id);

  return { token, expiresAt };
}

/**
 * 超出并发上限时删掉最旧的几个。
 *
 * 显式排除刚创建的那个：同一毫秒内建两个会话时 createdAt 相同，
 * 排序不稳定，可能把新会话当最旧的删掉。
 */
async function capSessions(userId: string, keepSessionId: string) {
  const total = await prisma.session.count({ where: { userId } });
  if (total <= MAX_SESSIONS_PER_USER) return;

  const stale = await prisma.session.findMany({
    where: { userId, id: { not: keepSessionId } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: total - MAX_SESSIONS_PER_USER,
    select: { id: true },
  });

  if (stale.length === 0) return;
  await prisma.session.deleteMany({
    where: { id: { in: stale.map((row) => row.id) } },
  });
}

/** 删除当前请求携带的会话 */
export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  if (!raw || !OPAQUE_TOKEN_RE.test(raw)) return;
  await prisma.session.deleteMany({ where: { tokenHash: sha256(raw) } });
}

/** 吊销某用户的全部会话（重置密码时用） */
export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}

/** 吊销除当前会话以外的会话（改密时用） */
export async function revokeOtherSessions(
  userId: string,
  keepSessionId: string,
): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId, id: { not: keepSessionId } },
  });
}

/**
 * cookie 的 secure 由 APP_ORIGIN 的 scheme 决定，不看 NODE_ENV。
 * CI 里 `npm start` 跑在 http://127.0.0.1:3000，用 NODE_ENV 判断
 * 会让 Secure cookie 在真实浏览器里静默失效。
 */
export function sessionCookieOptions() {
  const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  let secure = false;
  try {
    secure = new URL(origin).protocol === "https:";
  } catch {
    secure = false;
  }
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export function guestCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: sessionCookieOptions().secure,
    maxAge: Math.floor(GUEST_TTL_MS / 1000),
  };
}

/** 读取访客标识；格式不符视为没有 */
export async function readGuestId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(GUEST_COOKIE)?.value;
  if (!raw || !OPAQUE_TOKEN_RE.test(raw)) return null;
  return raw;
}

/** 生成新的访客标识（首次匿名收藏时签发） */
export function createGuestId(): string {
  return createOpaqueToken();
}
