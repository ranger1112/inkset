# ThemeDock · 公众号主题库

一个公众号排版主题的浏览、预览、创作平台。

P0 阶段只做 **官方主题 + 画廊 + 管理编辑器**：管理员用 `ADMIN_TOKEN` 创建、编辑、发布主题；所有访客可以浏览、预览、下载主题 JSON。账号、创作者投稿、审核、支付按路线图后续接入。

![画廊](docs/gallery.png)

## 现在有什么

- 画廊：搜索、标签筛选、按最新 / 下载 / 收藏排序、分页（每页 24，上限 100）
- 主题详情：390px 手机宽度预览、元数据、下载 JSON
- **在线排版 Studio**：写 Markdown、选主题、实时预览、一键复制富文本粘进公众号后台
- **文章风格抽取**：粘贴公众号文章链接，解析内联样式并归纳成可编辑的主题 tokens
- 管理后台：`ADMIN_TOKEN` 登录、主题列表、新建 / 编辑 / 发布 / 下架
- 可视化编辑器：颜色、字号、行高、标题风格、间距、代码块、引用、表格
- JSON 高级模式：直接编辑完整主题 JSON，服务端 Zod 校验
- 主题协议：受限 JSON 设计令牌，**不允许上传 CSS / JS / HTML**
- 种子主题：纸感极简、技术蓝、杂志暖橙、夜幕琥珀（暗色）、朱砂印记

## 技术栈

| 层 | 选择 |
|---|---|
| 框架 | Next.js 16 App Router + React 19 |
| 样式 | Tailwind CSS 4 |
| 数据库 | Postgres 16（Docker Compose） |
| ORM | Prisma 6 |
| 校验 | Zod 4 |
| Markdown | marked 18 + 自定义 renderer |
| 管理员鉴权 | `ADMIN_TOKEN` + `x-admin-token` 请求头 |

## 快速开始

### 1. 启动数据库

先启动 Docker Desktop，然后在项目目录执行：

```bash
docker compose up -d db
```

Postgres 映射到宿主机 **5434** 端口（5433 可能被其他项目占用）。连接串在 `.env` 里。

### 2. 安装依赖

```bash
npm install
```

### 3. 初始化数据库

```bash
npx prisma migrate dev --name init
npm run db:seed
```

种子脚本会创建：

- `admin@local` 管理员用户
- `paper-minimal` / `tech-blue` / `magazine-warm` 三套官方主题

### 4. 启动

```bash
npm run dev
```

不启动服务也能跑的安全 / 协议检查：

```bash
npm run check
```

打开：

- 画廊：http://localhost:3000
- 管理后台：http://localhost:3000/admin

管理后台需要 `.env` 里的 `ADMIN_TOKEN`：

```bash
# Windows
type .env | findstr ADMIN_TOKEN
# macOS / Linux
grep ADMIN_TOKEN .env
```

### 生产模式

```bash
npm run build
npm start
```

## 在线排版 Studio

打开 http://localhost:3000/studio：

1. 选一套已发布主题
2. 左边写 Markdown，右边实时预览（本地草稿自动保存，换设备不同步）
3. 点「复制到公众号」，到公众号后台编辑器里直接粘贴

复制走的是剪贴板 `text/html`，内联样式会一起带过去；不支持 `ClipboardItem` 的浏览器会退回到 `execCommand("copy")`。图片需要先在微信里上传，本工具不改动图片地址。

## 从文章抽取风格

管理后台 → 「从文章导入」，或访问 `/admin/import`：

1. 粘贴 `mp.weixin.qq.com` 文章链接
2. 服务端抓取正文，解析 `<style>` 规则与行内样式
3. 归纳成主题 tokens（配色、字号、行高、间距、边框）
4. 先保存为草稿，确认后再发布

抽取规则：

- 优先级：行内 `style` > `<style>` 规则 > 同类元素多数票 > 默认值
- 兼容两种常见排版：真正的 `<p>` 段落，以及「每个文字块一个 `<section>`」
- 只认 `mp.weixin.qq.com`，禁止跳转到其他域名；响应上限 8MB、抓取超时 20 秒
- 解析前剥掉 `<script>` 和注释，缩小体积
- 抽取结果必须通过主题协议校验才会返回

## 管理后台

### 新建主题

`/admin` → 新建主题：

1. 填名称、slug、描述、标签、许可证、版本
2. 用颜色选择器和滑杆调样式，右侧实时预览
3. 保存草稿，或直接发布
4. 需要精细控制时点「JSON 模式」，编辑完整 JSON 后「应用 JSON」

### 编辑 / 下架

`/admin` → 主题列表 → 编辑。已发布的主题可以「下架」，回到草稿状态。

### 当前鉴权边界

P0 没有用户账号，只有管理员：

- 写接口统一检查 `x-admin-token`
- `ADMIN_TOKEN` 未配置时，写接口返回 503
- token 用 SHA-256 摘要后做常量时间比较，不泄露长度和匹配前缀
- 失败限流：单客户端 1 分钟错 10 次锁 60 秒；全站 1 分钟错 60 次同样锁 60 秒（防止伪造 `x-forwarded-for` 绕过）
- 锁定期内返回 `429` 和 `Retry-After` 头；锁定按客户端而非 token，猜对也不能插队
- 管理页面的 token 存在 `sessionStorage`，关闭标签页即失效

> P0 适合本地或内网使用。公开部署前必须接账号、审核、限流；不要把 `ADMIN_TOKEN` 暴露给访客。

## 主题协议

主题是**受限 JSON 设计令牌**，不是 CSS/JS。

```jsonc
{
  "schemaVersion": 1,
  "slug": "paper-minimal",
  "name": "纸感极简",
  "description": "米白背景、深灰正文，适合长文阅读。",
  "platform": "wechat",
  "category": "minimal",
  "tags": ["极简", "长文", "浅色"],
  "license": "MIT",
  "version": "1.0.0",
  "price": 0,
  "currency": "CNY",
  "tokens": {
    "page": {
      "background": "#faf9f7",
      "color": "#333333",
      "fontFamily": "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif",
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

校验规则（`src/lib/theme-schema.ts`）：

- 只允许白名单 key，未知 key 直接拒绝
- 颜色：`#rgb` / `#rrggbb` / `rgb()` / `rgba()` / `transparent`
- 长度：数字 + `px/em/rem/%`，`margin/padding` 最多 4 段
- 字体：只允许预置字体栈
- 禁止 `url(`、`expression(`、`javascript:`、`<`、`>`、`@import`、`position`
- JSON 主题上限 64KB（Markdown 预览上限 200KB），写接口对请求体做同样的检查
- 颜色只接受结构化写法（十六进制 / 数字 rgb），`style` 属性值在渲染时再做一次转义
- Markdown 里的原始 HTML 会被转义，不执行

## 目录结构

```text
wechat-theme-gallery/
├─ prisma/
│  ├─ schema.prisma          # User / Theme / ThemeVersion
│  └─ seed.ts                # 管理员 + 3 套官方主题
├─ src/
│  ├─ app/
│  │  ├─ page.tsx            # 画廊
│  │  ├─ themes/[slug]/      # 主题详情
│  │  ├─ admin/              # 管理后台 + 编辑器
│  │  └─ api/                # 公共 / 管理 API
│  ├─ components/
│  │  ├─ ThemeCard.tsx
│  │  ├─ ThemePreview.tsx
│  │  ├─ ThemeDownloadButton.tsx
│  │  └─ ThemeEditor.tsx
│  └─ lib/
│     ├─ theme-schema.ts     # Zod 协议 + 白名单
│     ├─ render.ts           # Markdown -> 内联样式 HTML
│     ├─ theme-extract.ts    # 从文章 HTML 抽取 tokens
│     ├─ wechat-article.ts   # 抓取公众号文章（SSRF 防护）
│     ├─ clipboard.ts        # 富文本剪贴板
│     ├─ themes.ts           # 种子主题
│     ├─ theme-query-params.ts # 列表查询参数解析（纯函数）
│     ├─ rate-limit.ts       # 失败计数 + 锁定（可注入时钟）
│     ├─ theme-queries.ts
│     ├─ prisma.ts
│     └─ admin.ts
├─ scripts/
│  ├─ check-themes.ts        # 种子主题校验（失败退出码 1）
│  ├─ check-render.ts        # renderer + 安全校验（失败退出码 1）
│  ├─ check-query-params.ts  # 查询参数与分页逻辑校验（失败退出码 1）
│  ├─ check-auth.ts          # 常量时间比较与限流校验（失败退出码 1）
│  ├─ check-import.ts        # 文章样式抽取与归一化校验（失败退出码 1）
│  ├─ e2e-admin.ts           # 管理 API 端到端测试（E2E_BASE_URL，默认 3000）
│  └─ screenshot-admin.mjs   # 管理/编辑器截图（同上）
├─ docs/                     # 截图
├─ docker-compose.yml
└─ .env.example
```

## API

```text
GET    /api/themes                      已发布主题列表（?q=&tag=&sort=&page=&pageSize=）
GET    /api/themes/[slug]               主题详情
POST   /api/themes/[slug]/download      下载 JSON + 下载计数
POST   /api/render                      Markdown + tokens -> 内联 HTML

GET    /studio                          在线排版工作台
GET    /admin/import                    文章风格抽取页
POST   /api/admin/import-article        解析公众号文章 -> 主题 tokens（需管理员）

GET    /api/admin/verify                校验 ADMIN_TOKEN
GET    /api/admin/themes                全部主题（含草稿）
POST   /api/admin/themes                新建
GET    /api/admin/themes/[id]           单个主题
PUT    /api/admin/themes/[id]           更新
POST   /api/admin/themes/[id]/publish   发布
POST   /api/admin/themes/[id]/unpublish 下架
POST   /api/admin/validate              只校验不保存
```

## 路线图

| 阶段 | 内容 |
|---|---|
| **P0（当前）** | 官方主题画廊 + 管理编辑器 + JSON 协议 |
| P1 | 邮箱验证码账号、创作者投稿、审核队列（先审后发） |
| P2 | 可信创作者先发后审、收藏、创作者主页、举报 |
| P3 | 付费主题字段启用、订单/权益（主题 JSON 难 DRM，建议卖更新/支持/商用授权） |
| P4 | 多平台 renderer：小红书 / 知乎 / 百家号（先抽象 tokens，再加 adapter） |

## 无障碍与触控

- 标题用 `clamp()` 自适应，390px 手机宽度下不挤压
- 辅助信息（`eyebrow`）最小 10px，避免移动端不可读
- 导航、按钮、卡片标题、分页等交互元素热区 ≥ 44px
- 键盘焦点统一为 2px 青绿轮廓，使用 `outline-none` 的控件单独补 `focus-visible`
- 已适配 `prefers-reduced-motion`

**已知取舍**：画廊的标签胶囊视觉高度为 36px，低于 44px 触控标准。原因是 15 个标签在 390px 宽度下若按 44px 排布需要横向滚动三屏，隐藏标签比略小的热区更影响可用性。当前采用换行布局，所有标签可见。

## 安全

- 主题只接受白名单 JSON tokens，不允许任意 CSS/JS
- Markdown 原始 HTML 转义显示
- 写接口必须带 `ADMIN_TOKEN`，常量时间比较 + 失败限流
- 预览 HTML 由服务端 renderer 生成，不把用户内容塞进 `<style>`
- `.env` 已被 `.gitignore` 忽略；不要提交真实 token

## 常见问题

| 现象 | 处理 |
|---|---|
| 画廊提示数据库没连上 | 启动 Docker Desktop；`docker compose up -d db`；确认 `.env` 的端口是 5434 |
| 5434 也被占用 | 改 `docker-compose.yml` 的宿主端口和 `.env` 的 `DATABASE_URL` |
| 管理后台 401 | `.env` 的 `ADMIN_TOKEN` 和管理页输入不一致；重启 dev server 让新 env 生效 |
| 管理后台一直显示“检查登录状态” | 确认 dev server 已重启；用 `localhost:3000` 访问；`next.config.ts` 已配置 `allowedDevOrigins` |
| 想重置数据库 | `npx prisma migrate reset`，然后 `npm run db:seed` |
| 发布时提示 slug 占用 | 换一个 slug；slug 全局唯一 |

## 截图

| 画廊 | 主题详情 |
|---|---|
| ![](docs/gallery.png) | ![](docs/theme-detail.png) |

| 管理后台 | 可视化编辑器 |
|---|---|
| ![](docs/admin.png) | ![](docs/editor.png) |

暗色主题实样：

| 夜幕琥珀 |
|---|
| ![](docs/theme-detail-dark.png) |

移动端：

| 画廊（手机） |
|---|
| ![](docs/gallery-mobile.png) |
