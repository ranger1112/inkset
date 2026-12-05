import { z } from "zod";

/**
 * 统一的邮箱 schema。
 *
 * Zod 4 的 z.email() 要求域名带点，所以 `admin@local` 会被拒绝——
 * 种子管理员因此改名成 `admin@inkset.local`。改这里之前先看
 * scripts/check-auth.ts 里的回归断言。
 */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email());

export const passwordSchema = z
  .string()
  .min(8, "密码至少 8 位")
  .max(200, "密码最长 200 位");

export const nameSchema = z
  .string()
  .trim()
  .min(1, "名字不能为空")
  .max(40, "名字最长 40 个字符");

export const registerSchema = z.object({
  email: emailSchema,
  name: nameSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "令牌格式不正确");

export const resetPasswordSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({ token: tokenSchema });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
});

export const profileSchema = z.object({ name: nameSchema });

/**
 * 只接受站内相对路径。`//evil.com`、`https://evil`、`/\evil`
 * 都会被判为不安全，回退到 fallback。
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//")) return fallback;
  if (value.includes("\\")) return fallback;
  return value;
}
