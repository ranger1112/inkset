/**
 * 极简邮件发送层。
 *
 * - 配了 SMTP_URL → 用 nodemailer 发信
 * - 没配 → 把完整链接打到控制台（开发环境）
 * - 生产环境没配 SMTP → 调用方要能感知（找回密码返回 503）
 *
 * 不发 HTML 邮件：纯文本 + 单个链接，既够用又躲开邮件客户端的
 * 样式兼容问题和 HTML 注入面。
 */

import { logger } from "@/lib/logger";

export type MailInput = {
  to: string;
  subject: string;
  text: string;
};

/** 生产环境没有 SMTP 时返回 true，调用方据此决定是否降级 */
export function isMailerConfigured(): boolean {
  return Boolean(process.env.SMTP_URL);
}

export function appOrigin(): string {
  return process.env.APP_ORIGIN ?? "http://localhost:3000";
}

export function buildLink(path: string, params: Record<string, string>): string {
  const url = new URL(path, appOrigin());
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

let warnedAboutMissingSmtp = false;

// transport 复用：每次发信都 createTransport 会反复建连接池
let cachedTransport: { smtpUrl: string; send: (input: unknown) => Promise<unknown> } | null =
  null;

async function getTransport(smtpUrl: string) {
  if (cachedTransport?.smtpUrl === smtpUrl) return cachedTransport;

  const { default: nodemailer } = await import("nodemailer");
  const transport = nodemailer.createTransport(smtpUrl);
  cachedTransport = {
    smtpUrl,
    send: (input) => transport.sendMail(input as Parameters<typeof transport.sendMail>[0]),
  };
  return cachedTransport;
}

export async function sendMail({ to, subject, text }: MailInput): Promise<void> {
  const smtpUrl = process.env.SMTP_URL;

  if (!smtpUrl) {
    // 生产环境绝不把邮件正文（含验证/重置令牌）打到日志里
    if (process.env.NODE_ENV === "production") {
      if (!warnedAboutMissingSmtp) {
        warnedAboutMissingSmtp = true;
        logger.warn("mail.smtp_missing", {
          hint: "未配置 SMTP_URL：邮件不会真正发出，注册与找回密码将失效",
        });
      }
      return;
    }

    // 开发环境把链接打印到控制台，方便无 SMTP 时跑通流程
    console.log(
      [
        "",
        "──────────── 邮件（未配置 SMTP，仅打印）────────────",
        `收件人: ${to}`,
        `主题: ${subject}`,
        "",
        text,
        "──────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
    return;
  }

  // 动态导入：没有 SMTP 时完全不加载 nodemailer
  const transport = await getTransport(smtpUrl);
  const from = process.env.MAIL_FROM ?? "Inkset <no-reply@localhost>";

  await transport.send({ from, to, subject, text });
}

/**
 * 纯函数版本的邮件正文构造，方便单测。
 *
 * 只做最基本的头字段清洗：CRLF 会被剥离，避免头注入。
 */
export function buildMessage(input: {
  to: string;
  subject: string;
  body: string;
}): { to: string; subject: string; text: string } {
  return {
    to: stripHeaderInjection(input.to),
    subject: stripHeaderInjection(input.subject),
    text: input.body,
  };
}

function stripHeaderInjection(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}
