# 贡献指南

谢谢师兄愿意动手 ✨ 这个项目还在 P0，接口和协议都在动，先看完下面再开工。

## 先跑起来

```bash
docker compose up -d db
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

环境要求：Node 22+、Docker Desktop。Postgres 映射到宿主机 **5434**。

`.env` 从 `.env.example` 复制，**不要提交真实密码或 SMTP 凭据**。

## 提交之前必须跑

```bash
npx tsc --noEmit     # 类型
npm run lint         # ESLint
npm run check        # 协议与安全回归（不依赖数据库）
npm run check:db     # Postgres 共享限流集成回归（需要已 migrate 的数据库）
npm run build        # 构建
```

改了 API 或鉴权就再跑一次 e2e（需要服务在跑 + 数据库已 seed）：

```bash
ADMIN_PASSWORD=<你的管理员密码> npx tsx scripts/e2e-admin.ts
npx tsx scripts/e2e-auth.ts   # 账号与收藏的集成测试
```

CI 会跑全部这些步骤，本地绿了基本不会红。

## 改代码时的约定

**主题协议是安全边界。** 动 [`src/lib/theme-schema.ts`](../src/lib/theme-schema.ts) 或 [`src/lib/render.ts`](../src/lib/render.ts) 时：

1. 先读 [`docs/theme-protocol.md`](theme-protocol.md)
2. 只加白名单正则，**不要**写「过滤危险子串」式的黑名单补丁
3. 新字段要在 `scripts/check-render.ts` 里补一条回归断言
4. 渲染路径上任何来自 token 的值都必须经过 `css()`，不能直接拼进 `style="..."`

**新 API 路由要处理边界输入。** 请求体可能是 `null`、数组、超长字符串——参考 [`src/lib/http.ts`](../src/lib/http.ts) 里的 `readJsonObjectBody`。

**不要引入新的 CSS 注入面。** 预览 HTML 由服务端 renderer 生成，不要把用户内容塞进 `<style>` 或 `dangerouslySetInnerHTML`。

**管理接口必须走 `requireAdmin()`。** 布局守卫不是安全边界，Next 16 的布局在客户端导航时不重渲染。

## 提交规范

Commit message 用 Conventional Commits + 中文摘要：

```
feat(studio): 支持从剪贴板恢复上次草稿
fix(render): 表格字号未经过 css() 转义
docs(protocol): 补全 18 组 token 字段表
```

一个提交只做一件事。格式化、依赖升级、业务改动分开提。

## PR

1. 从 `main` 切分支：`feat/xxx`、`fix/xxx`
2. 描述里写清楚：改了什么、为什么改、怎么验证的
3. CI 必须绿
4. 涉及协议的改动，PR 里贴一段修改前后的主题 JSON 对比

## 数据库迁移

**不要用 `npx prisma db push`。** 迁移里手写了 `Favorite` 的 CHECK 约束和邮箱小写唯一索引，
`db push` 会把它们丢掉。只用 `migrate dev` / `migrate deploy`。

收藏计数与 `Favorite` 表可能因为手工改库而漂移，用 `npx tsx scripts/repair-favorite-counts.ts --fix` 重算。

## 安全

发现漏洞请不要开公开 issue，按 [SECURITY.md](../SECURITY.md) 的流程处理。

## 协议

提交即表示同意你的贡献以 [MIT](../LICENSE) 协议发布。
