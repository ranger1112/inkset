import { debugTokensEnabled } from "../src/lib/auth/debug";
import { constantTimeEqual } from "../src/lib/auth/crypto";
import {
  emailSchema,
  passwordSchema,
  safeNextPath,
} from "../src/lib/auth/email";
import { buildMessage } from "../src/lib/auth/mailer";
import { COPY, buildMailText } from "../src/lib/auth/token-issuance";
import {
  OPAQUE_TOKEN_RE,
  createOpaqueToken,
  sha256,
} from "../src/lib/auth/tokens";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  needsRehash,
  verifyPassword,
} from "../src/lib/auth/password";
import {
  FailureLimiter,
  MemoryRateLimitStore,
  QuotaLimiter,
} from "../src/lib/rate-limit";

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

async function main() {
  // —— 常量时间比较 ——
  check("相同 token 通过", constantTimeEqual("same-token", "same-token"));
  check("不同 token 拒绝", !constantTimeEqual("wrong-token", "right-token"));
  check("长度不同不抛错并拒绝", !constantTimeEqual("short", "much-longer-token"));
  check("空串与空串相等", constantTimeEqual("", ""));
  check("空串与非空串拒绝", !constantTimeEqual("", "token"));
  check("只差一个字符拒绝", !constantTimeEqual("token-a", "token-b"));
  check("前缀相同但长度不同拒绝", !constantTimeEqual("token", "token-"));

  // —— 密码哈希 ——
  const hash = await hashPassword("correct horse battery staple");
  check("哈希格式自描述", hash.startsWith("scrypt$32768$8$1$"));
  check("正确密码通过", await verifyPassword("correct horse battery staple", hash));
  check("错误密码拒绝", !(await verifyPassword("wrong password", hash)));
  check("空密码拒绝", !(await verifyPassword("", hash)));
  check("哈希不含明文", !hash.includes("correct horse battery staple"));

  const second = await hashPassword("correct horse battery staple");
  check("同一密码两次哈希不同（加盐）", hash !== second);
  check("第二个哈希同样能验证", await verifyPassword("correct horse battery staple", second));

  const unicode = await hashPassword("密码🔐密码");
  check("unicode 密码往返", await verifyPassword("密码🔐密码", unicode));

  check("畸形哈希不抛错并拒绝", !(await verifyPassword("x", "not-a-hash")));
  check("空哈希拒绝", !(await verifyPassword("x", "")));
  check(
    "旧参数需要 rehash",
    needsRehash(`scrypt$16384$8$1$${Buffer.alloc(8).toString("base64")}$${Buffer.alloc(8).toString("base64")}`),
  );
  check("当前参数不需要 rehash", !needsRehash(hash));
  check("畸形哈希需要 rehash", needsRehash("garbage"));

  check(
    "dummy 哈希可用于等耗时比较",
    (await verifyPassword("anything", DUMMY_PASSWORD_HASH)) === false,
  );

  // —— 令牌 ——
  const token = createOpaqueToken();
  check("令牌 43 字符", token.length === 43);
  check("令牌匹配正则", OPAQUE_TOKEN_RE.test(token));
  check("令牌不含 base64 的 +/= 字符", !/[+/=]/.test(token));

  const tokens = new Set(Array.from({ length: 100 }, () => createOpaqueToken()));
  check("100 个令牌不重复", tokens.size === 100);

  check("sha256 确定性", sha256(token) === sha256(token));
  check("sha256 是 64 位 hex", /^[0-9a-f]{64}$/.test(sha256(token)));
  check("不同令牌摘要不同", sha256(token) !== sha256(createOpaqueToken()));
  check("正则拒绝过短令牌", !OPAQUE_TOKEN_RE.test("short"));
  check("正则拒绝路径穿越", !OPAQUE_TOKEN_RE.test("../../etc/passwd"));
  check("正则拒绝 42 字符", !OPAQUE_TOKEN_RE.test("a".repeat(42)));
  check("正则接受 43 字符", OPAQUE_TOKEN_RE.test("a".repeat(43)));

  // —— 邮箱 schema ——
  // 回归断言：Zod 4 要求域名带点，admin@local 不合法，种子管理员因此改名
  check("admin@local 被拒绝（种子改名回归）", !emailSchema.safeParse("admin@local").success);
  check("admin@inkset.local 通过", emailSchema.safeParse("admin@inkset.local").success);

  const normalized = emailSchema.safeParse("  Admin@Inkset.Local  ");
  check("邮箱大小写与空格归一", normalized.success && normalized.data === "admin@inkset.local");

  check("a@b.co 通过", emailSchema.safeParse("a@b.co").success);
  check("无 @ 的字符串拒绝", !emailSchema.safeParse("not-an-email").success);
  check("空串拒绝", !emailSchema.safeParse("").success);

  check("短密码拒绝", !passwordSchema.safeParse("1234567").success);
  check("8 位密码通过", passwordSchema.safeParse("12345678").success);
  check("超长密码拒绝", !passwordSchema.safeParse("a".repeat(201)).success);

  // —— next 跳转消毒 ——
  check("正常路径放行", safeNextPath("/account") === "/account");
  check("带查询串放行", safeNextPath("/admin?x=1") === "/admin?x=1");
  check("协议相对 URL 拒绝", safeNextPath("//evil.com") === "/");
  check("绝对 URL 拒绝", safeNextPath("https://evil.com") === "/");
  check("反斜杠路径拒绝", safeNextPath("/\\evil") === "/");
  check("javascript: 拒绝", safeNextPath("javascript:alert(1)") === "/");
  check("非字符串回退", safeNextPath(undefined) === "/");
  check("自定义 fallback 生效", safeNextPath("//evil", "/login") === "/login");

  // 控制字符会被 WHATWG URL 解析器剥掉，从而把 /<TAB>/evil.com 解析成 http://evil.com
  check("制表符绕过拒绝", safeNextPath("/\t/evil.com") === "/");
  check("换行符绕过拒绝", safeNextPath("/\n/evil.com") === "/");
  check("回车符绕过拒绝", safeNextPath("/\r/evil.com") === "/");
  check("NUL 字节绕过拒绝", safeNextPath("/\u0000/evil.com") === "/");
  check("DEL 字节绕过拒绝", safeNextPath("/\u007f/evil.com") === "/");

  // —— 调试链接开关（生产环境必须关闭） ——
  const savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    AUTH_DEBUG_TOKENS: process.env.AUTH_DEBUG_TOKENS,
    CI_ALLOW_DEBUG_TOKENS: process.env.CI_ALLOW_DEBUG_TOKENS,
    APP_ORIGIN: process.env.APP_ORIGIN,
    TRUST_PROXY: process.env.TRUST_PROXY,
  };

  process.env.AUTH_DEBUG_TOKENS = "1";
  process.env.APP_ORIGIN = "http://localhost:3000";

  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  delete process.env.CI_ALLOW_DEBUG_TOKENS;
  check("生产环境即使开了 AUTH_DEBUG_TOKENS 也关闭", !debugTokensEnabled());

  process.env.CI_ALLOW_DEBUG_TOKENS = "1";
  check("CI 显式豁免后可用", debugTokensEnabled());

  delete process.env.CI_ALLOW_DEBUG_TOKENS;
  (process.env as Record<string, string | undefined>).NODE_ENV = "development";
  check("开发环境 + localhost 可用", debugTokensEnabled());

  process.env.APP_ORIGIN = "https://inkset.example.com";
  check("公网域名一律关闭", !debugTokensEnabled());

  process.env.APP_ORIGIN = "http://127.0.0.1:3000";
  check("127.0.0.1 可用", debugTokensEnabled());

  process.env.AUTH_DEBUG_TOKENS = "0";
  check("未显式开启时关闭", !debugTokensEnabled());

  // —— 客户端标识（防伪造 X-Forwarded-For） ——
  const { getClientKey } = await import("../src/lib/request-identity");
  const spoofed = new Request("http://localhost/", {
    headers: { "x-forwarded-for": "1.2.3.4" },
  });

  delete process.env.TRUST_PROXY;
  check("未声明代理时返回 null（不共享桶）", getClientKey(spoofed) === null);

  process.env.TRUST_PROXY = "0";
  check("TRUST_PROXY=0 时返回 null", getClientKey(spoofed) === null);

  process.env.TRUST_PROXY = "1";
  check("声明代理后采信 X-Forwarded-For", getClientKey(spoofed) === "1.2.3.4");

  const invalidIp = new Request("http://localhost/", {
    headers: { "x-forwarded-for": "not-an-ip" },
  });
  check("非法 IP 返回 null", getClientKey(invalidIp) === null);

  const realIpOnly = new Request("http://localhost/", {
    headers: { "x-real-ip": "5.6.7.8" },
  });
  check("无 XFF 时采信 x-real-ip", getClientKey(realIpOnly) === "5.6.7.8");

  process.env.TRUST_PROXY = "1";
  const chain = new Request("http://localhost/", {
    headers: { "x-forwarded-for": "9.9.9.9, 10.0.0.1" },
  });
  check("多跳链路取第一段", getClientKey(chain) === "9.9.9.9");

  // 还原环境
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  // —— 邮件头清洗 ——
  const msg = buildMessage({
    to: "a@b.co\r\nBcc: attacker@evil.com",
    subject: "主题\r\nX-Injected: 1",
    body: "正文",
  });
  check("To 头的 CRLF 注入被剥离", !msg.to.includes("\n") && !msg.to.includes("\r"));
  check("Subject 头的 CRLF 注入被剥离", !msg.subject.includes("\n"));
  check("正文保持原样", msg.text === "正文");

  // —— FailureLimiter ——
  let now = 1_000_000;
  const limiter = new FailureLimiter(
    {
      namespace: "test-failure",
      maxFailures: 3,
      windowMs: 10_000,
      lockoutMs: 30_000,
    },
    new MemoryRateLimitStore(),
    () => now,
  );

  check("初始允许", (await limiter.check("client")).allowed);
  check("第 1 次失败后仍允许", (await limiter.recordFailure("client")).allowed);
  check("第 2 次失败后仍允许", (await limiter.recordFailure("client")).allowed);

  const third = await limiter.recordFailure("client");
  check("第 3 次失败触发锁定", !third.allowed);
  if (!third.allowed) {
    check("锁定剩余时间正确", third.retryAfterMs === 30_000);
  }

  const locked = await limiter.check("client");
  check("锁定期内 check 拒绝", !locked.allowed);
  if (!locked.allowed) {
    check("check 返回剩余锁定时间", locked.retryAfterMs === 30_000);
  }

  now += 30_000;
  check("锁定到期后恢复", (await limiter.check("client")).allowed);
  check("其他客户端不受影响", (await limiter.check("other")).allowed);

  now += 1;
  await limiter.recordFailure("sliding");
  await limiter.recordFailure("sliding");
  now += 10_000;
  await limiter.recordFailure("sliding");
  check("窗口过期后计数从头开始", (await limiter.recordFailure("sliding")).allowed);
  await limiter.recordFailure("sliding");
  check("新窗口内第 3 次触发锁定", !(await limiter.recordFailure("sliding")).allowed);

  await limiter.recordFailure("success-clear");
  await limiter.recordFailure("success-clear");
  await limiter.recordSuccess("success-clear");
  check("清除后第 1 次失败仍允许", (await limiter.recordFailure("success-clear")).allowed);
  check("清除后第 2 次失败仍允许", (await limiter.recordFailure("success-clear")).allowed);
  check("清除后第 3 次失败触发锁定", !(await limiter.recordFailure("success-clear")).allowed);

  await limiter.recordFailure("a");
  await limiter.recordFailure("a");
  await limiter.recordFailure("a");
  check("a 已锁定", !(await limiter.check("a")).allowed);
  check("b 仍允许", (await limiter.check("b")).allowed);

  const many = new FailureLimiter(
    {
      namespace: "test-many",
      maxFailures: 2,
      windowMs: 1000,
      lockoutMs: 1000,
    },
    new MemoryRateLimitStore(),
    () => now,
  );
  for (let index = 0; index < 1500; index += 1) {
    await many.recordFailure(`key-${index}`);
  }
  now += 10_000;
  check("大量 key 后仍可正常判定", (await many.check("key-0")).allowed);
  check("锁定过期大量 key 后新失败重新计数", (await many.recordFailure("fresh")).allowed);

  // —— QuotaLimiter ——
  let quotaNow = 5_000_000;
  const quota = new QuotaLimiter(
    {
      namespace: "test-quota",
      maxFailures: 3,
      windowMs: 60_000,
      lockoutMs: 0,
    },
    new MemoryRateLimitStore(),
    () => quotaNow,
  );

  check("配额初始允许", (await quota.check("q")).allowed);
  check("第 1 次消费允许", (await quota.consume("q")).allowed);
  check("第 2 次消费允许", (await quota.consume("q")).allowed);
  check("第 3 次消费允许", (await quota.consume("q")).allowed);
  check("第 4 次消费拒绝", !(await quota.consume("q")).allowed);
  check("配额耗尽后 check 拒绝", !(await quota.check("q")).allowed);

  const denied = await quota.check("q");
  if (!denied.allowed) {
    check("配额拒绝带剩余时间", denied.retryAfterMs > 0);
  }

  quotaNow += 60_000;
  check("窗口重置后恢复", (await quota.check("q")).allowed);
  check("新窗口内可再次消费", (await quota.consume("q")).allowed);

  check("其他 key 不受影响", (await quota.check("other")).allowed);

  // —— 验证邮件正文 ——
  const verifyMail = buildMailText(
    COPY.verify_email,
    "https://example.com/verify-email?token=abc",
  );
  check("邮件含品牌抬头", verifyMail.includes("Inkset"));
  check("邮件含标题", verifyMail.includes("验证你的邮箱"));
  check("邮件含完整链接", verifyMail.includes("https://example.com/verify-email?token=abc"));
  check("邮件含复制提示", verifyMail.includes("复制到浏览器地址栏"));
  check("邮件含有效期说明", verifyMail.includes("24 小时"));
  check("邮件含安全提示", verifyMail.includes("忽略这封邮件"));
  check("邮件是纯文本", !/<[a-z][^>]*>/i.test(verifyMail));

  const resetMail = buildMailText(
    COPY.reset_password,
    "https://example.com/reset-password?token=abc",
  );
  check("重置邮件标题正确", resetMail.includes("重置密码"));
  check("重置邮件含 30 分钟有效期", resetMail.includes("30 分钟"));
  check("重置邮件提示其它设备失效", resetMail.includes("立即失效"));

  if (failures > 0) {
    console.error(`${failures} 项失败`);
    process.exit(1);
  }
  console.log("全部通过");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
