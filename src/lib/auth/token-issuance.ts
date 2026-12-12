import { prisma } from "@/lib/prisma";
import { logger, errorMessage } from "@/lib/logger";
import { buildLink, sendMail } from "./mailer";
import { createOpaqueToken, sha256 } from "./tokens";

export type AuthTokenPurpose = "verify_email" | "reset_password";

const TTL_MS: Record<AuthTokenPurpose, number> = {
  verify_email: 24 * 60 * 60 * 1000,
  reset_password: 30 * 60 * 1000,
};

export const COPY: Record<
  AuthTokenPurpose,
  {
    path: string;
    subject: string;
    title: string;
    intro: string;
    points: string[];
    footer: string;
  }
> = {
  verify_email: {
    path: "/verify-email",
    subject: "验证你的 Inkset 邮箱",
    title: "验证你的邮箱",
    intro: "欢迎来到 Inkset。点击下面的链接确认邮箱，验证后即可登录。",
    points: [
      "验证后可以收藏主题、保存排版风格、投稿到画廊",
      "链接 24 小时内有效，过期后可以在登录页重新发送",
    ],
    footer: "如果这不是你本人的操作，忽略这封邮件即可，你的邮箱不会被注册。",
  },
  reset_password: {
    path: "/reset-password",
    subject: "重置你的 Inkset 密码",
    title: "重置密码",
    intro: "我们收到了重置 Inkset 密码的请求。点击下面的链接设置新密码。",
    points: [
      "链接 30 分钟内有效",
      "重置成功后，其它设备上的登录会立即失效",
    ],
    footer: "如果不是你本人操作，请忽略这封邮件，你的密码不会被改变。",
  },
};

/**
 * 纯文本邮件正文。
 *
 * 故意不发 HTML：公众号主题库的用户多半用邮件客户端直接看链接，
 * 纯文本既躲开 HTML 注入面，也不会在各类客户端里变形。
 * 排版靠留白与分隔线，不靠样式。
 */
export function buildMailText(
  copy: (typeof COPY)[AuthTokenPurpose],
  url: string,
): string {
  return [
    "Inkset · 公众号主题库",
    "",
    copy.title,
    "",
    copy.intro,
    "",
    "  " + url,
    "",
    "如果上面的链接点不开，把它整行复制到浏览器地址栏。",
    "",
    ...copy.points.map((point) => `· ${point}`),
    "",
    "————————————",
    copy.footer,
    "",
    "Inkset · 为公众号排版挑一个顺眼的主题",
  ].join("\n");
}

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
  next?: string,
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
  const url = buildLink(copy.path, { token: raw, ...(next ? { next } : {}) });

  await sendMail({
    to: email,
    subject: copy.subject,
    text: buildMailText(copy, url),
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
  next?: string,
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
  const url = buildLink(copy.path, { token: raw, ...(next ? { next } : {}) });

  void sendMail({
    to: email,
    subject: copy.subject,
    text: buildMailText(copy, url),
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
