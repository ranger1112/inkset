# Inkset · 公众号主题库

[![CI](https://github.com/ranger1112/inkset/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ranger1112/inkset/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

公众号排版主题的浏览、预览、创作平台。主题是**受限 JSON 设计令牌**，不是 CSS/JS——安全、可预览、可导出。

![画廊](docs/gallery.png)

## 能干什么

- 画廊：搜索、标签筛选、按最新 / 收藏排序、分页
- **收藏**：匿名也能收藏，登录后自动并入账号；/favorites 集中查看
- **创作者主页**：/u/[handle] 展示某位作者的全部已发布主题与统计
- 点主题卡片直接进排版页，没有中间详情页；完整 tokens 由 `GET /api/themes/[slug]` 提供
- **主题排版工作台**：从任意主题进入，左写 Markdown、右实时预览，还能微调字体 / 字号 / 行高 / 颜色
- **风格保存**：微调结果存成自己的私有风格，随时继续编辑；想公开再投稿
- **投稿与审核**：创作者提交 → 管理员在审核队列通过或驳回（必填理由）
- **文章风格抽取**：粘贴公众号文章链接，解析内联样式归纳成可编辑 tokens
- 账号体系：注册 / 邮箱验证 / 登录 / 找回密码 / 个人资料；收藏支持匿名→登录自动合并
- 管理后台：管理员角色登录，可视化编辑器 / JSON 模式 / 文章导入 / 发布下架
- **公众号草稿同步**：登录作者可把当前正文、微调、正文图和封面同步到自有公众号草稿箱；首版按一个自有号 + 一个授权 Inkset 账号配置，真实写入需在微信后台完成发布确认
- 5 套官方主题：纸感极简、技术蓝、杂志暖橙、夜幕琥珀、朱砂印记

## 技术栈

Next.js 16 App Router · React 19 · Tailwind CSS 4 · Prisma 6 · Postgres 16 · Zod 4 · marked 18

## 快速开始

```bash
docker compose up -d db      # Postgres 映射到宿主机 5434
cp .env.example .env         # 按需改 ADMIN_PASSWORD / APP_ORIGIN
npm install
npx prisma migrate dev
npm run db:seed              # 管理员 + 5 套官方主题
npm run dev
```

- 画廊 http://localhost:3000
- 管理后台 http://localhost:3000/admin，用 `.env` 里的 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 登录
- 不启服务也能跑协议与安全回归：`npm run check`

生产模式：`npm run build && npm start`。

### 公众号草稿同步配置

同步入口只对登录用户显示，实际权限由服务端 `WECHAT_USER_ID` 控制。首版按一个自有公众号 + 一个授权 Inkset 账号设计：

```bash
WECHAT_APP_ID="..."
WECHAT_APP_SECRET="..."
WECHAT_ACCOUNT_NAME="我的公众号"
WECHAT_USER_ID="Inkset User.id"   # 不是邮箱
# 本地/CI 可用模拟接口，不写入真实公众号：
# WECHAT_MOCK="1"
```

`WECHAT_APP_SECRET` 只在服务端读取，不会返回浏览器。真实公众号还需在微信后台配置服务器出口 IP 白名单，并具备正文图片、永久素材和草稿读写权限。浏览器只拿到目标账号名、可用状态和脱敏错误。

## 公网部署

### Docker Compose（推荐）

```bash
cp .env.example .env
# 至少修改：POSTGRES_PASSWORD、APP_ORIGIN=https://你的域名、ADMIN_PASSWORD、SMTP_URL
# POSTGRES_PASSWORD 是必填项，缺省时 compose 会直接报错退出（不会静默用弱口令）
docker compose up -d --build
docker compose exec app npm run db:seed   # 首次部署：管理员 + 官方主题
```

- 应用容器启动时自动执行 `prisma migrate deploy`；健康检查是 `GET /api/health`
- 宿主端口冲突时用 `APP_PORT=3100 docker compose up -d`；`APP_ORIGIN` 要跟着改
- 应用端口只绑定 `127.0.0.1`，公网流量必须经同机反向代理；**不要把应用或数据库端口改成 `0.0.0.0`**
- 反代跑在容器里时，把它接入 compose 网络并删除 app 的端口映射；`TRUST_PROXY=1` 只在应用端口不可被公网直达时使用
- `RATE_LIMIT_STORE=postgres`（生产默认）让多实例共享限流；单实例可改 `memory`
- 放在 Nginx / Caddy 后面时设置 `TRUST_PROXY=1`，否则按 IP 的限流维度会被跳过（启动日志会告警）
- Nginx 需保留原始 `Host`（`proxy_set_header Host $host;`），并把 `X-Forwarded-For` **覆盖**为 `$remote_addr`；不要追加客户端传入值，否则可以伪造 IP 限流与同源判断
- `APP_ORIGIN` 必须是 https，会话 cookie 才会带 `Secure`
- 多副本部署时建议把迁移拆成独立 job，避免并发迁移；所有实例必须连同一个 Postgres
- 首次在已有大表上跑迁移时，搜索索引的 `CREATE INDEX` 会短暂阻塞写入，建议在维护窗口执行

### 直接运行

```bash
npm run build
npm run db:migrate:deploy   # 或 npx prisma migrate deploy
npm start
```

启动日志会输出 JSON 行格式的部署自检告警（`deployment.*`）与未捕获的服务端错误（`request.error`）。

### 数据库备份

`backup-inkset-db.sh` 用 `pg_dump -Fc` 把 `wechat-theme-db` 导出到 `/home/ubuntu/backups/inkset`，保留 14 天；建议放进 crontab（例如每天 04:27）。恢复时：

```bash
docker compose exec -T db pg_restore -U postgres -d wechat_themes --clean --if-exists \
  < /home/ubuntu/backups/inkset/inkset-YYYYmmdd-HHMMSS.pgcustom
```

## 排版、微调与投稿

`/typeset/[slug]`（画廊里点任意主题卡片直达）：左边写 Markdown，中间 390px 实时预览（客户端直出，无网络往返），右边是主题细节面板。面板里能调正文的字体 / 字号 / 行高 / 颜色、标题字号字重、段间距、链接 / 引用 / 代码块配色，代码块还能选 Mac 窗口外框与语法高亮。**所有输入都要过协议白名单**——字体只有 4 个预置栈，颜色只接受结构化写法，不存在任意 CSS 的口子。

调好的风格可以存成「我的风格」（`UserVariant`），在 `/account` 里继续编辑或删除。未登录也能排版和微调，结果暂存在本机；保存时才要求登录。

「我的风格」里点投稿会创建一个 `ownerType = community` 的主题，进 `/workspace` 工作台。提交审核后状态变 `pending`，内容锁定；管理员在 `/admin/review` 审核队列里通过（变 `published` 并写入版本记录）或驳回（`rejected` + 必填理由，创作者在工作台能看到）。待审状态可以撤回成草稿。

`/import`：粘贴 `mp.weixin.qq.com` 链接 → 服务端抓正文、解析 `<style>` 与行内样式 → 归纳 tokens → 先存草稿。所有登录用户可用（不要求邮箱已验证），管理员保存为官方主题、普通用户保存为社区草稿。抽取优先级：行内 `style` > `<style>` 规则 > 同类元素多数票 > 默认值。只认 `mp.weixin.qq.com`，不跟随跨域跳转，响应上限 8MB、超时 20 秒，每用户每小时 10 次。

## 主题协议

主题是受限 JSON，未知 key 直接拒绝：

```jsonc
{
  "schemaVersion": 1,
  "slug": "paper-minimal",
  "name": "纸感极简",
  "platform": "wechat",
  "category": "minimal",
  "tags": ["极简", "长文"],
  "license": "MIT",
  "version": "1.0.0",
  "price": 0,
  "currency": "CNY",
  "tokens": {
    "page": {
      "background": "#faf9f7",
      "color": "#333333",
      "fontFamily": "-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif",
      "fontSize": "16px",
      "lineHeight": "1.9",
      "padding": "28px 20px"
    },
    "headings": {
      "h1": { "fontSize": "26px", "fontWeight": "700", "color": "#1f1f1f", "lineHeight": "1.45", "margin": "0 0 24px" },
      "h2": { "fontSize": "22px", "fontWeight": "700", "color": "#1f1f1f", "lineHeight": "1.5", "margin": "36px 0 16px", "paddingLeft": "12px", "borderLeft": "3px solid #2f6f68" }
    },
    "paragraph": { "margin": "0 0 18px", "fontSize": "16px", "lineHeight": "1.9", "color": "#333333" },
    "link": { "color": "#2f6f68", "borderBottom": "1px dashed #9fc4bf" },
    "inlineCode": { "background": "#f2f0ec", "color": "#b4552d", "fontSize": "14px", "padding": "2px 6px", "borderRadius": "3px" },
    "codeBlock": { "background": "#f2f0ec", "color": "#333333", "fontSize": "13px", "lineHeight": "1.7", "padding": "14px 16px", "borderRadius": "6px" },
    "blockquote": { "background": "#f5f2ed", "color": "#6b645c", "borderLeft": "3px solid #d8d2c8", "padding": "12px 16px", "margin": "20px 0" },
    "list": { "paddingLeft": "24px", "margin": "0 0 18px" },
    "listItem": { "margin": "8px 0", "lineHeight": "1.8" },
    "table": { "borderColor": "#e5e0d8", "headerBackground": "#f2f0ec", "cellPadding": "8px 10px", "fontSize": "14px" },
    "hr": { "borderTop": "1px solid #e5e0d8", "margin": "28px 0" },
    "image": { "maxWidth": "100%", "borderRadius": "4px", "display": "block", "margin": "16px auto" }
  }
}
```

校验要点（`src/lib/theme-schema.ts`）：

- 颜色只接受结构化写法：`#rgb` / `#rrggbb` / 数字 `rgb()` / `rgba()` / `transparent`，渲染时再转义一次
- 长度限 `px/em/rem/%`，`margin/padding` 最多 4 段；字体只允许预置字体栈
- 禁 `url(`、`expression(`、`javascript:`、`<`、`>`、`@import`、`position`、引号和反斜杠
- 主题 JSON ≤ 64KB，Markdown ≤ 200KB；Markdown 原始 HTML 转义显示

## API

```text
GET  /api/themes                    已发布列表（?q=&tag=&sort=&page=&pageSize=，只返回 preview）
GET  /api/themes/[slug]             主题详情（完整 tokens）
POST /api/render                    Markdown + tokens → 内联 HTML
POST /api/import-article            解析公众号文章（登录用户）
GET  /api/health                    健康检查（数据库连通性）

GET  /api/favorites                 收藏列表（登录 / 游客）
PUT|DELETE /api/favorites/[slug]    收藏 / 取消收藏
GET|POST /api/variants              我的风格列表 / 新建
GET|PATCH|DELETE /api/variants/[id] 单个风格
GET|POST /api/workspace/themes      我的投稿列表 / 新建草稿
GET|PUT /api/workspace/themes/[id]  单个投稿
POST /api/workspace/themes/[id]/submit | /withdraw

POST /api/auth/register | login | logout | verify-email
POST /api/auth/forgot-password | reset-password | change-password
POST /api/auth/resend-verification
GET  /api/auth/session · PATCH /api/auth/profile

GET  /api/admin/verify              当前管理员身份
GET  /api/admin/themes              全部主题（含草稿）
POST /api/admin/themes              新建
GET  /api/admin/themes/[id]         单个主题
PUT  /api/admin/themes/[id]         更新（版本冲突返回 409）
POST /api/admin/themes/[id]/publish | /unpublish
POST /api/admin/themes/[id]/approve | /reject
POST /api/admin/validate            只校验不保存
```

## 安全

- 密码用 `crypto.scrypt`（N=32768），哈希自描述、可平滑升级；会话令牌 32 字节随机串，库存 SHA-256 摘要
- 会话走 `httpOnly` cookie，绝对 30 天过期；改密吊销其它会话，重置密码吊销全部
- 邮箱验证：未验证不能登录；找回密码、重发验证恒返回 200，不泄露账号是否存在
- 写接口校验同源 + 要求 JSON Content-Type；限流状态生产默认存 Postgres（`RATE_LIMIT_STORE=postgres`），多实例/重启共享
- 按 IP 的限流只在 `TRUST_PROXY=1` 且请求来自可信反代时生效；启动日志会对缺失配置告警
- 响应统一带 CSP、`X-Frame-Options`、`X-Content-Type-Options`、`Referrer-Policy` 等安全头
- 请求体按字节流式限额，不依赖可能缺失或撒谎的 `Content-Length`
- 后台写接口全部走 `requireAdmin()`，`role !== "admin"` 返回 403
- `.env` 已被 `.gitignore` 忽略，不要提交真实密码；公开部署前配好 `SMTP_URL` 与 `APP_ORIGIN`

## 无障碍与触控

标题用 `clamp()` 自适应；导航、按钮、卡片标题等热区 ≥ 44px；键盘焦点统一 2px 轮廓；适配 `prefers-reduced-motion`。

**已知取舍**：画廊标签胶囊 36px，低于 44px。15 个标签按 44px 排布会让 390px 手机横向滚动三屏，隐藏标签比略小的热区更影响可用性，所以选择换行布局、全部可见。

## 目录

```text
src/lib/    theme-schema（协议）· render（Markdown→内联 HTML）· theme-extract（样式抽取）
            wechat-article（抓取，SSRF 防护）· rate-limit*（共享限流）· logger · auth/*
            favorites · variants · workspace · theme-preview（列表 DTO）
src/app/    page.tsx 画廊 · typeset/[slug] 排版 · workspace 投稿 · u/[handle] 创作者主页
            favorites · account · admin（编辑器 / review / import）· api · error / not-found
src/        instrumentation.ts（启动自检与服务端错误日志）
scripts/    check-*.ts 协议与安全回归 · check:db Postgres 限流集成 · e2e-* 端到端
prisma/     schema.prisma（… / RateLimitEntry）· migrations/ · seed.ts
Dockerfile · docker-compose.yml（db + app）
docs/       theme-protocol.md（完整协议：18 组 tokens 字段表）· manual-qa.md（真机验收）· *.png 截图
```

完整协议见 **[docs/theme-protocol.md](docs/theme-protocol.md)**：顶层字段约束、8 种取值类型、18 组 token 的每个字段与渲染映射、版本语义。

## 常见问题

| 现象 | 处理 |
|---|---|
| 画廊提示数据库没连上 | 启动 Docker Desktop；`docker compose up -d db`；确认 `.env` 端口是 5434 |
| 管理后台被弹回登录 | 用的不是管理员账号，或会话过期；重新登录 |
| 注册后收不到邮件 | 没配 `SMTP_URL` 时链接会打印到控制台 |
| 发布提示 slug 占用 | slug 全局唯一，换一个 |
| 想重置数据库 | `npx prisma migrate reset`，再 `npm run db:seed` |

## 路线图

P0 官方画廊 + 管理编辑器 ✅ → P1 账号 / 排版工作台 / 投稿审核 ✅ → P2 收藏 / 创作者主页 ✅ → P3 付费字段 → P4 多平台 renderer（小红书 / 知乎 / 百家号）。

更多截图见 [docs/](docs/)：排版工作台、暗色主题、文章导入、移动端、登录与账号页、管理后台。真机验收步骤见 [docs/manual-qa.md](docs/manual-qa.md)。

## 参与

- 贡献流程与提交规范：[CONTRIBUTING.md](CONTRIBUTING.md)
- 漏洞报告：[SECURITY.md](SECURITY.md)（**不要开公开 issue**）
- 协议实现：[docs/theme-protocol.md](docs/theme-protocol.md) · 权威代码 [`src/lib/theme-schema.ts`](src/lib/theme-schema.ts)
- 协议：[MIT](LICENSE)
