# Inkset · 公众号主题库

[![CI](https://github.com/ranger1112/wechat-theme-gallery/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ranger1112/wechat-theme-gallery/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

公众号排版主题的浏览、预览、创作平台。主题是**受限 JSON 设计令牌**，不是 CSS/JS——安全、可预览、可导出。

![画廊](docs/gallery.png)

## 能干什么

- 画廊：搜索、标签筛选、按最新 / 下载 / 收藏排序、分页
- **收藏**：匿名也能收藏，登录后自动并入账号；/favorites 集中查看
- **创作者主页**：/u/[handle] 展示某位作者的全部已发布主题与统计
- 主题详情：390px 手机宽度预览 + JSON 下载
- **主题排版工作台**：从任意主题进入，左写 Markdown、右实时预览，还能微调字体 / 字号 / 行高 / 颜色
- **风格保存**：微调结果存成自己的私有风格，随时继续编辑；想公开再投稿
- **投稿与审核**：创作者提交 → 管理员在审核队列通过或驳回（必填理由）
- **文章风格抽取**：粘贴公众号文章链接，解析内联样式归纳成可编辑 tokens
- 账号体系：注册 / 邮箱验证 / 登录 / 找回密码 / 个人资料；收藏支持匿名→登录自动合并
- 管理后台：管理员角色登录，可视化编辑器 / JSON 模式 / 文章导入 / 发布下架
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

## 排版、微调与投稿

`/typeset/[slug]`（从主题详情页的「使用排版」进入）：左边写 Markdown，右边 390px 实时预览，最右是主题细节面板。面板里能调正文的字体 / 字号 / 行高 / 颜色、h2 的字号字重、段落间距、链接与引用配色。**所有输入都要过协议白名单**——字体只有 4 个预置栈，颜色只接受结构化写法，不存在任意 CSS 的口子。

调好的风格可以存成「我的风格」（`UserVariant`），在 `/account` 里继续编辑或删除。未登录也能排版和微调，结果暂存在本机；保存时才要求登录。

「我的风格」里点投稿会创建一个 `ownerType = community` 的主题，进 `/workspace` 工作台。提交审核后状态变 `pending`，内容锁定；管理员在 `/admin/review` 审核队列里通过（变 `published` 并写入版本记录）或驳回（`rejected` + 必填理由，创作者在工作台能看到）。待审状态可以撤回成草稿。

`/admin/import`：粘贴 `mp.weixin.qq.com` 链接 → 服务端抓正文、解析 `<style>` 与行内样式 → 归纳 tokens → 先存草稿。抽取优先级：行内 `style` > `<style>` 规则 > 同类元素多数票 > 默认值。只认 `mp.weixin.qq.com`，不跟随跨域跳转，响应上限 8MB、超时 20 秒。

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
GET  /api/themes                    已发布列表（?q=&tag=&sort=&page=&pageSize=）
GET  /api/themes/[slug]             主题详情
POST /api/themes/[slug]/download    下载 JSON + 下载计数
POST /api/render                    Markdown + tokens → 内联 HTML
POST /api/admin/import-article      解析公众号文章（管理员）

GET  /api/admin/verify              当前管理员身份
GET  /api/admin/themes              全部主题（含草稿）
POST /api/admin/themes              新建
GET  /api/admin/themes/[id]         单个主题
PUT  /api/admin/themes/[id]         更新（版本冲突返回 409）
POST /api/admin/themes/[id]/publish | /unpublish
POST /api/admin/validate            只校验不保存
```

## 安全

- 密码用 `crypto.scrypt`（N=32768），哈希自描述、可平滑升级；会话令牌 32 字节随机串，库存 SHA-256 摘要
- 会话走 `httpOnly` cookie，绝对 30 天过期；改密吊销其它会话，重置密码吊销全部
- 邮箱验证：未验证不能登录；找回密码、重发验证恒返回 200，不泄露账号是否存在
- 写接口校验同源 + 要求 JSON Content-Type；失败限流按 IP 与邮箱双维度
- 后台写接口全部走 `requireAdmin()`，`role !== "admin"` 返回 403
- `.env` 已被 `.gitignore` 忽略，不要提交真实密码；公开部署前配好 `SMTP_URL` 与 `APP_ORIGIN`

## 无障碍与触控

标题用 `clamp()` 自适应；导航、按钮、卡片标题等热区 ≥ 44px；键盘焦点统一 2px 轮廓；适配 `prefers-reduced-motion`。

**已知取舍**：画廊标签胶囊 36px，低于 44px。15 个标签按 44px 排布会让 390px 手机横向滚动三屏，隐藏标签比略小的热区更影响可用性，所以选择换行布局、全部可见。

## 目录

```text
src/lib/    theme-schema（协议）· render（Markdown→内联 HTML）· theme-extract（样式抽取）
            wechat-article（抓取，SSRF 防护）· auth/* · favorites · variants · workspace
src/app/    page.tsx 画廊 · themes/[slug] · typeset/[slug] 排版 · workspace 投稿
            u/[handle] 创作者主页 · favorites · account · admin（编辑器 / review / import）· api
scripts/    check-*.ts 协议与安全回归 · e2e-{admin,auth,variants,workspace}.ts 端到端 · screenshot-admin.mjs
prisma/     schema.prisma（User / Session / AuthToken / Theme / ThemeVersion / Favorite / UserVariant）· seed.ts
docs/       theme-protocol.md（完整协议：18 组 tokens 字段表）· *.png 截图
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

更多截图见 [docs/](docs/)：主题详情、暗色主题、文章导入、移动端、登录与账号页、管理后台。

## 参与

- 贡献流程与提交规范：[CONTRIBUTING.md](CONTRIBUTING.md)
- 漏洞报告：[SECURITY.md](SECURITY.md)（**不要开公开 issue**）
- 协议实现：[docs/theme-protocol.md](docs/theme-protocol.md) · 权威代码 [`src/lib/theme-schema.ts`](src/lib/theme-schema.ts)
- 协议：[MIT](LICENSE)
