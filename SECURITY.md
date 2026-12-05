# 安全策略

## 报告漏洞

**请不要开公开 issue。**

推荐用 GitHub 的私密漏洞报告：仓库 → **Security** → **Report a vulnerability**。

如果该入口不可用，直接联系维护者：`1648186705@qq.com`，邮件标题写 `[ThemeDock Security]`。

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
| `ADMIN_TOKEN` 单一共享密钥 | P0 没有账号体系，只适合本地 / 内网 |
| 写接口不校验来源 IP | 部署在内网时由反向代理负责 |
| 文章抽取只允许 `mp.weixin.qq.com` | 防 SSRF，不接受任意 URL |
| 颜色 / 长度只接受结构化写法 | 阻止 `var()`、`calc()`、`url()` 组合出注入 |
| 主题不接受任意 CSS / JS / HTML | 协议核心约束，不会放开 |
| Markdown 原始 HTML 被转义 | 不执行用户提供的 HTML |

## 重点关注的面

如果你在做审计，这几处最值得看：

1. **`src/lib/theme-schema.ts`** — 协议白名单。任何能让 token 值逃出 `style="..."` 属性的输入都是有效漏洞
2. **`src/lib/render.ts`** — `css()` 与 `escapeStyleValue()` 的转义是否覆盖所有拼接路径
3. **`src/lib/wechat-article.ts`** — SSRF 防护：host 白名单、手动重定向、体积与超时上限
4. **`src/lib/admin.ts`** — 常量时间比较与失败限流
5. **`src/lib/http.ts`** — 请求体大小限制是否可绕过

## 部署提醒

- `.env` 已被 `.gitignore` 忽略，不要提交真实 `ADMIN_TOKEN`
- 公开部署前必须补上：账号体系、投稿审核、按 IP / 账号的限流
- `ADMIN_TOKEN` 应该是足够长的随机串（32 字节以上）
- 不要在有公网入口的环境里使用默认的 `postgres/postgres` 数据库凭据
