# 主题协议 v1

Inkset 的主题是一个 **JSON 设计令牌文档**，不是 CSS、不是 HTML、不是 JS。服务端用这份令牌驱动 Markdown renderer 生成内联样式 HTML。

任何工具想读写本项目的主题文件，只要遵守这份文档即可互通。唯一的权威实现是 [`src/lib/theme-schema.ts`](../src/lib/theme-schema.ts)；本文与代码不一致时以代码为准。

## 1. 顶层结构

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
  "tokens": { /* 见第 3 节 */ }
}
```

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `schemaVersion` | `1` | 否 | 只能为字面量 `1`，默认 `1` |
| `slug` | string | 是 | `^[a-z0-9]+(?:-[a-z0-9]+)*$`，2–60 字符，全局唯一 |
| `name` | string | 是 | 去空格后 1–40 字符 |
| `description` | string | 是 | 去空格后 1–200 字符 |
| `platform` | `"wechat"` | 否 | 目前只有这一个值，默认 `"wechat"` |
| `category` | string | 否 | `minimal` / `tech` / `magazine` / `warm` / `dark` / `other` |
| `tags` | string[] | 是 | 1–5 个，每个 1–12 字符，**不可重复** |
| `license` | string | 是 | `MIT` / `CC-BY-4.0` / `CC0-1.0` / `All Rights Reserved` |
| `version` | string | 是 | 严格三段 SemVer，如 `1.0.0` |
| `price` | integer | 否 | ≥ 0，单位是**分**，默认 `0` |
| `currency` | string | 否 | `CNY` / `USD`，默认 `CNY` |
| `tokens` | object | 是 | 见第 3 节 |

顶层与 token 内部都是 `strictObject`：**出现未知 key 直接拒绝**，不做静默忽略。

## 2. 取值类型

所有 token 值为 `string`，长度 ≤ 200，并统一经过禁用片段检查：

```
url(   expression(   javascript:   @import   <   >   position:   behavior:   -moz-binding   "   '   \   ;
```

引号、分号、反斜杠会从 `style="..."` 属性或 CSS 声明里逃逸，因此一律拒绝。

| 类型 | 允许的写法 | 说明 |
|---|---|---|
| `color` | `#rgb` `#rgba` `#rrggbb` `#rrggbbaa`；`rgb()` / `rgba()` 用数字或百分比，alpha 为 0–1 数值或百分比；`transparent`；`currentColor` | 只接受结构化写法，不允许括号里任意字符 |
| `length` | `-?数字(px\|em\|rem\|%\|vh\|vw)?` | **单位可省略**（如 `0`、`1.9`） |
| `lengthList` | 1–4 个 `length` 或 `auto`，空格分隔 | 对应 margin / padding 简写 |
| `border` | `0` / `none` / `<数字><px\|em\|rem> <solid\|dashed\|dotted> <color>` | 例：`3px solid #2f6f68` |
| `lineHeight` | 无单位数值 / `px\|em\|rem` / `normal` | `1.9` 与 `27px` 都合法 |
| `letterSpacing` | `px\|em\|rem` / `normal` | 不接受无单位负值以外的裸数 |
| `fontWeight` | `normal` / `bold` / `100`…`900` | 字符串形式 |
| `fontFamily` | 4 个预置字体栈之一 | 不接受任意字体名 |

预置字体栈（必须逐字符一致）：

```text
-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif
'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace
Georgia, 'Times New Roman', serif
system-ui, -apple-system, sans-serif
```

## 3. tokens 结构

`tokens` 下 **18 个分组全部必填**，可以传空对象 `{}`；组内每个字段都是可选的。`headings` 必须包含 `h1`–`h6` 六个键（各自可以是 `{}`）。

```jsonc
"tokens": {
  "page": {}, "headings": { "h1": {}, "h2": {}, "h3": {}, "h4": {}, "h5": {}, "h6": {} },
  "paragraph": {}, "link": {}, "linkUrl": {}, "strong": {}, "em": {}, "del": {},
  "inlineCode": {}, "codeBlock": {}, "codeLang": {}, "blockquote": {},
  "list": {}, "listItem": {}, "table": {}, "hr": {}, "image": {}, "checkbox": {}
}
```

最小合法主题就是上面这个形状 + 顶层必填字段。

### 3.1 分组字段表

| 分组 | 字段 | 类型 | 渲染到 |
|---|---|---|---|
| `page` | `background` `color` | color | 最外层 `<section>` |
| | `fontFamily` | fontFamily | 同上 |
| | `fontSize` `lineHeight` | length / lineHeight | 同上 |
| | `padding` | lengthList | 同上 |
| `headings.h1`–`h6` | `fontSize` `paddingLeft` `paddingBottom` | length | 对应 `<hN>` |
| | `fontWeight` | fontWeight | 同上 |
| | `color` | color | 同上 |
| | `lineHeight` | lineHeight | 同上 |
| | `margin` | lengthList | 同上 |
| | `borderLeft` `borderBottom` | border | 同上 |
| | `letterSpacing` | letterSpacing | 同上 |
| `paragraph` | `margin` | lengthList | 正文 `<p>` |
| | `fontSize` `lineHeight` `color` | length / lineHeight / color | 同上 |
| `link` | `color` | color | 微信模式下的 `<span>`；blog 模式的 `<a>` |
| | `textDecoration` | `none` / `underline` / `line-through` | 同上 |
| | `borderBottom` | border | 同上 |
| `linkUrl` | `fontSize` `color` `wordBreak` | length / color / `normal`\|`break-word`\|`break-all`\|`keep-all` | 微信模式里链接后面那段 `(url)` |
| `strong` | `fontWeight` `color` | fontWeight / color | `<strong>` |
| `em` | `fontStyle` | `normal` / `italic` | `<em>` |
| `del` | `color` | color | `<del>` |
| `inlineCode` | `background` `color` | color | 行内 `<code>` |
| | `fontSize` `fontFamily` | length / fontFamily | 同上 |
| | `padding` `borderRadius` | lengthList | 同上 |
| `codeBlock` | `background` `color` | color | 代码块外层 `<section>` 与 `<pre>` |
| | `fontSize` `lineHeight` | length / lineHeight | `<pre>` |
| | `fontFamily` | fontFamily | `<pre>` |
| | `padding` `borderRadius` | lengthList | 外层 `<section>` 内留白与圆角 |
| | `margin` | lengthList | 外层 `<section>` 外边距；缺省为 `20px 0` |
| `codeLang` | `fontSize` `color` | length / color | 代码块上方的语言标签 |
| | `marginBottom` | length | 同上 |
| | `letterSpacing` | letterSpacing | 同上 |
| `blockquote` | `background` `color` | color | `<blockquote>` |
| | `borderLeft` | border | 同上 |
| | `padding` `margin` `borderRadius` | lengthList | 同上 |
| `list` | `paddingLeft` | length | `<ul>` / `<ol>` |
| | `margin` | lengthList | 同上 |
| `listItem` | `margin` | lengthList | `<li>` |
| | `lineHeight` | lineHeight | 同上 |
| `table` | `margin` | lengthList | 表格外层 `<section>` 外边距；缺省为 `20px 0` |
| | `borderColor` | color | 单元格边框 |
| | `headerBackground` | color | 表头背景 |
| | `cellPadding` | lengthList | 单元格内边距 |
| | `fontSize` `color` | length / color | 单元格文字 |
| `hr` | `borderTop` | border | 分隔线 |
| | `margin` | lengthList | 同上 |
| `image` | `maxWidth` | length | `<img>` |
| | `borderRadius` `margin` | lengthList | 同上 |
| | `display` | `block` / `inline` / `inline-block` / `none` | 同上 |
| `checkbox` | `color` `fontWeight` | color / fontWeight | 任务列表的 ☑ / ☐ |

### 3.2 渲染器补充说明

- 代码块和表格使用已有外层 `<section>` 承载各自的 `margin`，缺省仍为 `20px 0`；表格保留 `overflow-x:auto`，窄屏可横向滚动。
- 排版微调与主题编辑器共用「区域间距」控件，分别编辑各区域的上下外边距；页面选项编辑 `page.padding` 上下内留白，不改左右值。普通块级元素仍遵循 CSS 外边距折叠规则，相邻间距不一定相加。
- `paragraph.margin` 保留历史兼容语义：上下值各折半后写为段落 `padding-top` / `padding-bottom`，段落 `margin` 归零。例如 `8px 0 24px` 渲染为段前 `4px`、段后 `12px`；控件显示实际留白，编辑时反向换算，未编辑的旧主题外观不变。
- 表头 / 单元格的 `text-align` 来自 Markdown 的对齐语法，只接受 `left` / `center` / `right`。
- 引用块内的段落上下间距归零，避免引用内部留白与引用本身的 padding 重复叠加。
- 微信模式不输出 `<a href>`（公众号会剥掉外链），改为带样式的 `<span>`，并在后面补 `(url)` 文本
- Markdown 里的原始 HTML 一律转义为文本
- 所有 `style` 属性值在拼接时再转义一次 `& < > "`，且丢弃含 `;` 或 `\` 的值

## 4. 版本语义

- `version` 是 SemVer 三段式，`price` 单位是分
- 主题第一次发布时写入一条 `ThemeVersion` 记录
- 已存在版本记录后：版本号**不能回退**；同版本号若 tokens 不同则拒绝（409），相同则幂等
- 草稿状态下版本号只是标签，可自由修改
- 下载得到的 JSON 就是第 1 节的结构，可直接作为另一个实例的导入输入

## 5. 安全边界

协议的目标是让主题**不可能**携带可执行的样式或脚本：

- 值必须匹配白名单正则，不做「过滤危险子串」式的黑名单修补
- 颜色不接受 `var()`、`calc()`、`attr()` 等可组合表达式
- 字体只允许 4 个预置栈，无法通过 `@font-face` 外联
- 未知 key 一律拒绝，避免未来字段被旧版本静默带入
- 主题 JSON ≤ 64KB；`/api/render` 的 Markdown ≤ 200KB

如果你发现协议存在绕过路径，请按 [SECURITY.md](../SECURITY.md) 报告。
