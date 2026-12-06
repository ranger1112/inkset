import { prisma } from "@/lib/prisma";
import { logger, errorMessage } from "@/lib/logger";
import { buildLink, sendMail } from "./mailer";
import { createOpaqueToken, sha256 } from "./tokens";

export type AuthTokenPurpose = "verify_email" | "reset_password";

const TTL_MS: Record<AuthTokenPurpose, number> = {
  verify_email: 24 * 60 * 60 * 1000,
  reset_password: 30 * 60 * 1000,
};

const COPY: Record<
  AuthTokenPurpose,
  { path: string; subject: string; lead: string; tail: string }
> = {
  verify_email: {
    path: "/verify-email",
    subject: "验证你的 Inkset 邮箱",
    lead: "点下面的链接确认邮箱，验证后才能登录：",
    tail: "链接 24 小时内有效。如果不是你本人操作，忽略这封邮件即可。",
  },
  reset_password: {
    path: "/reset-password",
    subject: "重置你的 Inkset 密码",
    lead: "点下面的链接设置新密码：",
    tail: "链接 30 分钟内有效。如果不是你本人操作，请立即修改密码。",
  },
};

export type IssuedToken = {
  /** 只用于开发/测试的完整链接，生产环境不要返回给客户端 */
  url: string;
  expiresAt: Date;
};

/**
 * 签发一个一次性令牌并发送邮件。
 *
 * 原始令牌只出现在邮件里，库里存的是 sha256 摘要。重新签发时
 * 会删除该用户同用途的未使用令牌，避免同时存在多个有效链接。
 */
export async function issueAuthToken(
  userId: string,
  email: string,
  purpose: AuthTokenPurpose,
): Promise<IssuedToken> {
  const raw = createOpaqueToken();
  const expiresAt = new Date(Date.now() + TTL_MS[purpose]);

  await prisma.$transaction([
    prisma.authToken.deleteMany({
      where: { userId, purpose, usedAt: null },
    }),
    prisma.authToken.create({
      data: {
        tokenHash: sha256(raw),
        userId,
        purpose,
        expiresAt,
      },
    }),
  ]);

  const copy = COPY[purpose];
  const url = buildLink(copy.path, { token: raw });

  await sendMail({
    to: email,
    subject: copy.subject,
    text: [copy.lead, "", url, "", copy.tail].join("\n"),
  });

  return { url, expiresAt };
}

/**
 * 签发令牌，但**不等待发信完成**。
 *
 * 用于找回密码 / 重发验证这类「恒返回成功」的接口：真实邮箱要走
 * SMTP 往返，不存在的邮箱立刻返回，两者耗时差就是可观测的账号枚举
 * 信道。把发信挪到响应之后，接口耗时就只取决于数据库写入。
 *
 * 失败只记日志，不影响调用方——否则「发信失败」本身又成了信号。
 */
export async function issueAuthTokenDeferred(
  userId: string,
  email: string,
  purpose: AuthTokenPurpose,
): Promise<IssuedToken> {
  const raw = createOpaqueToken();
  const expiresAt = new Date(Date.now() + TTL_MS[purpose]);

  await prisma.$transaction([
    prisma.authToken.deleteMany({
      where: { userId, purpose, usedAt: null },
    }),
    prisma.authToken.create({
      data: {
        tokenHash: sha256(raw),
        userId,
        purpose,
        expiresAt,
      },
    }),
  ]);

  const copy = COPY[purpose];
  const url = buildLink(copy.path, { token: raw });

  void sendMail({
    to: email,
    subject: copy.subject,
    text: [copy.lead, "", url, "", copy.tail].join("\n"),
  }).catch((error: unknown) => {
    logger.error("auth.mail.deferred_failed", {
      message: errorMessage(error),
    });
  });

  return { url, expiresAt };
}

/**
 * 原子消费令牌。
 *
 * 用条件 updateMany 保证并发下只有一次能成功：两个请求同时拿
 * 同一个令牌，只有一个 updateMany 的 count 会是 1。
 */
export async function consumeAuthToken(
  rawToken: string,
  purpose: AuthTokenPurpose,
): Promise<{ ok: true; userId: string } | { ok: false }> {
  const tokenHash = sha256(rawToken);

  const row = await prisma.authToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, purpose: true, usedAt: true, expiresAt: true },
  });

  if (!row) return { ok: false };
  if (row.purpose !== purpose) return { ok: false };
  if (row.usedAt) return { ok: false };
  if (row.expiresAt.getTime() <= Date.now()) return { ok: false };

  const hit = await prisma.authToken.updateMany({
    where: {
      id: row.id,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { usedAt: new Date() },
  });

  if (hit.count !== 1) return { ok: false };
  return { ok: true, userId: row.userId };
}
