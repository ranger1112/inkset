# 安全策略

## 报告漏洞

**请不要开公开 issue。**

推荐用 GitHub 的私密漏洞报告：仓库 → **Security** → **Report a vulnerability**（该入口已开启）。

请附上：

- 受影响的版本或 commit
- 复现步骤（能跑的最小输入最好）
- 影响判断（能读到什么、能改什么、需要什么前置条件）

## 支持范围

项目处于 P0，只有 `main` 分支受支持。修复会直接进 `main`。

## 已知的安全设计

下面这些是**有意为之**，不是漏洞：

| 设计 | 原因 |
|---|---|
| 限流在进程内实现 | 单实例部署够用；横向扩容要换成 Redis |
| 默认不采信 `X-Forwarded-For` | 该头可被客户端伪造；只有 `TRUST_PROXY=1` 声明存在可信代理时才读 |
| 游客收藏可被反复造 cookie 刷高 | 每 IP 有配额；收藏数只是展示信号，不是财务数据 |
| 注册会暴露邮箱是否已存在（409） | 完整体系的常见取舍，靠限流压住 |
| 找回密码 / 重发验证恒返回 200 | 防枚举，代价是用户分不清「已发送」和「邮箱不存在」 |
| 文章抽取只允许 `mp.weixin.qq.com` | 防 SSRF，不接受任意 URL |
| 颜色 / 长度只接受结构化写法 | 阻止 `var()`、`calc()`、`url()` 组合出注入 |
| 主题不接受任意 CSS / JS / HTML | 协议核心约束，不会放开 |
| Markdown 原始 HTML 被转义 | 不执行用户提供的 HTML |

## 账号体系的安全边界

- 密码：`crypto.scrypt`，参数 `N=32768, r=8, p=1`，哈希自描述，可平滑升级
- 会话令牌：32 字节随机 base64url，**库里只存 SHA-256 摘要**；cookie `httpOnly` + `SameSite=Lax`
- 绝对过期 30 天，不做滑动续期；改密吊销其它会话，重置密码吊销全部
- 邮箱验证令牌 24 小时、重置令牌 30 分钟，单次消费靠条件 `updateMany` 保证原子
- 写接口校验同源（`Origin` 与 `Host`）+ 要求 `Content-Type: application/json`
- 后台路由逐个调用 `requireAdmin()`；布局守卫只是入口引导，不是安全边界
- 未验证邮箱不能登录；生产环境没配 `SMTP_URL` 时找回密码返回 503 而不是假装成功

## 重点关注的面

如果你在做审计，这几处最值得看：

1. **`src/lib/theme-schema.ts`** — 协议白名单。任何能让 token 值逃出 `style="..."` 属性的输入都是有效漏洞
2. **`src/lib/render.ts`** — `css()` 与 `escapeStyleValue()` 的转义是否覆盖所有拼接路径
3. **`src/lib/auth/password.ts`** — scrypt 参数与常量时间比较
4. **`src/lib/auth/token-issuance.ts`** — 令牌签发与原子消费
5. **`src/lib/auth/session.ts`** — 会话校验、cookie 标志、并发会话上限
6. **`src/lib/favorites.ts`** — 合并逻辑的计数不变量
7. **`src/lib/wechat-article.ts`** — SSRF 防护：host 白名单、手动重定向、体积与超时上限
8. **`src/lib/http.ts`** — 请求体大小限制是否可绕过

## 部署提醒

- `.env` 已被 `.gitignore` 忽略，不要提交真实密码或 SMTP 凭据
- **务必设置 `APP_ORIGIN`**：邮件链接和 cookie 的 `secure` 判断都依赖它
- 生产环境必须配 `SMTP_URL`，否则没人能完成邮箱验证
- `ADMIN_PASSWORD` 应该是足够长的随机串；重新跑 `db:seed` 会重置管理员密码
- `AUTH_DEBUG_TOKENS=1` 会把验证/重置链接直接返回给调用方。生产环境（`NODE_ENV=production`）默认硬关闭，只有同时设置 `CI_ALLOW_DEBUG_TOKENS=1` 且 `APP_ORIGIN` 是本地地址才放行——**只给 CI 用，生产部署绝不能设这两个值**
- 反向代理后部署必须设 `TRUST_PROXY=1`，否则所有请求共用同一个限流桶（安全但严格）；直连部署保持默认，不要去读转发头
- 不要在有公网入口的环境里使用默认的 `postgres/postgres` 数据库凭据
