import { constantTimeEqual } from "../src/lib/admin";
import { FailureLimiter } from "../src/lib/rate-limit";

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

// —— 常量时间比较 ——
check("相同 token 通过", constantTimeEqual("same-token", "same-token"));
check("不同 token 拒绝", !constantTimeEqual("wrong-token", "right-token"));
check("长度不同不抛错并拒绝", !constantTimeEqual("short", "much-longer-token"));
check("空串与空串相等", constantTimeEqual("", ""));
check("空串与非空串拒绝", !constantTimeEqual("", "token"));
check(
  "只差一个字符拒绝",
  !constantTimeEqual("token-a", "token-b"),
);
check(
  "前缀相同但长度不同拒绝",
  !constantTimeEqual("token", "token-"),
);

// —— 限流器 ——
let now = 1_000_000;
const limiter = new FailureLimiter(
  { maxFailures: 3, windowMs: 10_000, lockoutMs: 30_000 },
  () => now,
);

check("初始允许", limiter.check("client").allowed);
check("第 1 次失败后仍允许", limiter.recordFailure("client").allowed);
check("第 2 次失败后仍允许", limiter.recordFailure("client").allowed);

const third = limiter.recordFailure("client");
check("第 3 次失败触发锁定", !third.allowed);
if (!third.allowed) {
  check("锁定剩余时间正确", third.retryAfterMs === 30_000);
}

const locked = limiter.check("client");
check("锁定期内 check 拒绝", !locked.allowed);
if (!locked.allowed) {
  check("check 返回剩余锁定时间", locked.retryAfterMs === 30_000);
}

now += 30_000;
check("锁定到期后恢复", limiter.check("client").allowed);

// 新客户端不受影响
check("其他客户端不受影响", limiter.check("other").allowed);

// 窗口滑动：失败次数在窗口结束后清零
now += 1;
limiter.recordFailure("sliding");
limiter.recordFailure("sliding");
now += 10_000;
limiter.recordFailure("sliding");
const sliding = limiter.recordFailure("sliding");
check("窗口过期后计数从头开始", sliding.allowed);
limiter.recordFailure("sliding");
check("新窗口内第 3 次触发锁定", !limiter.recordFailure("sliding").allowed);

// 成功会清除计数：清除后重新攒满 3 次才锁定
limiter.recordFailure("success-clear");
limiter.recordFailure("success-clear");
limiter.recordSuccess("success-clear");
check("清除后第 1 次失败仍允许", limiter.recordFailure("success-clear").allowed);
check("清除后第 2 次失败仍允许", limiter.recordFailure("success-clear").allowed);
check("清除后第 3 次失败触发锁定", !limiter.recordFailure("success-clear").allowed);

// 独立 key 互不干扰
limiter.recordFailure("a");
limiter.recordFailure("a");
limiter.recordFailure("a");
check("a 已锁定", !limiter.check("a").allowed);
check("b 仍允许", limiter.check("b").allowed);

// prune 不炸：大量 key 后仍正常工作
const many = new FailureLimiter({ maxFailures: 2, windowMs: 1000, lockoutMs: 1000 }, () => now);
for (let index = 0; index < 1500; index += 1) many.recordFailure(`key-${index}`);
now += 10_000;
check("大量 key 后仍可正常判定", many.check("key-0").allowed);
check("锁定过期大量 key 后新失败重新计数", many.recordFailure("fresh").allowed);

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
