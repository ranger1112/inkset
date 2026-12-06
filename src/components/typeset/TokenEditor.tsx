"use client";

import { useState } from "react";
import { applyBodyStyle, resolveBodyStyle } from "@/lib/body-style";
import {
  effectiveBlockSpacing,
  withUniformBlockSpacing,
  type BoxSpacing,
} from "@/lib/box-spacing";
import type { ThemeTokens } from "@/lib/theme-schema";

/**
 * 协议只接受这 4 个预置字体栈，逐字符一致。
 * 微调面板不能开放任意字体名，否则 @font-face 外联的口子就开了。
 */
const FONT_STACKS = [
  {
    label: "系统无衬线",
    value:
      "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
  },
  {
    label: "等宽",
    value: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
  },
  { label: "衬线", value: "Georgia, 'Times New Roman', serif" },
  { label: "系统 UI", value: "system-ui, -apple-system, sans-serif" },
];

const FONT_WEIGHTS = ["normal", "bold", "500", "600", "700", "800", "900"];

const DEFAULT_PARAGRAPH_MARGIN: BoxSpacing = {
  top: "0",
  right: "0",
  bottom: "16px",
  left: "0",
};

type Props = {
  tokens: ThemeTokens;
  onChange: (next: ThemeTokens) => void;
  onReset: () => void;
  dirty: boolean;
};

/**
 * 从 "16px" / "1.8" 里拆出数值与单位。
 *
 * `unitLess` 表示这个输入框接受无单位值（行高就是这种）。
 * 其它长度字段如果遇到裸数字，单位要落成 px 而不是空串——空串会让
 * 用户一改数字就产出 `margin: 12 0 20px` 这种非法 CSS。
 */
function splitLength(
  value: string | undefined,
  fallback: string,
  unitLess = false,
) {
  const raw = (value ?? fallback).trim();
  const match = raw.match(/^(-?\d+(?:\.\d+)?)(px|em|rem|%)?$/);
  if (!match) return { number: fallback.replace(/[^\d.]/g, ""), unit: "px" };
  const unit = match[2] ?? (unitLess ? "" : "px");
  return { number: match[1], unit };
}

function ColorInput({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string | undefined;
  onChange: (next: string) => void;
  hint?: string;
}) {
  // 只有 #rrggbb 能直接填进 <input type="color">，其它写法给个白色兜底
  const swatch = /^#[0-9a-fA-F]{6}$/.test(value ?? "") ? value! : "#ffffff";

  return (
    <label className="block">
      <span className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[11px] text-ink-soft">{label}</span>
        {hint ? <span className="text-[10px] text-muted">{hint}</span> : null}
      </span>
      <div className="flex items-stretch border border-line bg-background">
        <input
          type="color"
          value={swatch}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`${label}颜色`}
          className="h-10 w-10 shrink-0 cursor-pointer border-0 bg-transparent p-1"
        />
        <input
          type="text"
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 min-w-0 flex-1 border-l border-line bg-transparent px-2 font-mono text-[11px] outline-none focus:border-accent"
        />
      </div>
    </label>
  );
}

function LengthInput({
  label,
  value,
  onChange,
  units = ["px", "em", "rem"],
}: {
  label: string;
  value: string | undefined;
  onChange: (next: string) => void;
  units?: string[];
}) {
  // `units` 含空串说明这个字段允许无单位（行高就是这种）；
  // 其余长度字段必须带单位，否则整条 CSS 会被浏览器丢弃。
  const unitLess = units.includes("");
  const parsed = splitLength(value, "16px", unitLess);
  const [unit, setUnit] = useState(parsed.unit);
  // 输入框用本地字符串承接：删空时不强行回填 16，用户才能重输
  const [draft, setDraft] = useState(parsed.number);

  // 外部值变化（例如「恢复原样」）时同步回本地。
  // 用「渲染期对比上一次 prop」的官方模式，而不是在 effect 里 setState——
  // 后者会触发级联渲染，也被 lint 规则拦。
  const [syncedValue, setSyncedValue] = useState(value);
  if (value !== syncedValue) {
    const next = splitLength(value, "16px", unitLess);
    setSyncedValue(value);
    // 本地正在输入空值时不要覆盖用户的手动清空
    if (draft !== "") {
      setDraft(next.number);
      // 输入框本身必须始终有一个具体单位；裸数字由 splitLength 归一成 px
      setUnit(next.unit);
    }
  }

  return (
    <span className="block">
      {label ? (
        <span className="mb-1 block text-[11px] text-ink-soft">{label}</span>
      ) : null}
      <div className="flex border border-line bg-background">
        <input
          type="number"
          value={draft}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            // 空串不提交，等失焦时再恢复
            if (next !== "") onChange(`${next}${unit}`);
          }}
          onBlur={() => {
            if (draft === "") {
              const fallback = splitLength(value, "16px", unitLess).number;
              setDraft(fallback);
              onChange(`${fallback}${unit}`);
            }
          }}
          className="h-10 min-w-0 flex-1 bg-transparent px-2 font-mono text-[11px] outline-none focus:border-accent"
        />
        <select
          value={unit}
          onChange={(event) => {
            const next = event.target.value;
            setUnit(next);
            if (draft !== "") onChange(`${draft}${next}`);
          }}
          className="h-10 shrink-0 border-l border-line bg-transparent px-1 font-mono text-[11px] outline-none"
        >
          {units.map((item) => (
            <option key={item} value={item}>
              {item === "" ? "无单位" : item}
            </option>
          ))}
        </select>
      </div>
    </span>
  );
}

function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <details open className="border-b border-line py-3 last:border-b-0">
      <summary className="block w-full cursor-pointer py-2 text-xs font-medium text-ink-soft">
        {title}
      </summary>
      <div className="mt-3 grid grid-cols-2 gap-3">{children}</div>
    </details>
  );
}

export function TokenEditor({ tokens, onChange, onReset, dirty }: Props) {
  function patch(fn: (draft: ThemeTokens) => void) {
    // 结构化克隆一层，避免直接改父组件持有的对象
    const next = JSON.parse(JSON.stringify(tokens)) as ThemeTokens;
    fn(next);
    onChange(next);
  }

  // 相邻段落的上下 margin 会折叠成较大值，暴露「上 / 下」两个输入框
  // 只会让人以为改了没反应。这里只显示折叠后的实际间距。
  const blockSpacing = effectiveBlockSpacing(
    tokens.paragraph.margin,
    DEFAULT_PARAGRAPH_MARGIN,
  );

  // 正文字号 / 行高 / 颜色真正生效的是「段落合成值」，
  // 直接读 page.* 会拿到被 paragraph 覆盖掉的假值
  const body = resolveBodyStyle(tokens);

  function patchBlockSpacing(next: string) {
    patch((draft) => {
      draft.paragraph.margin = withUniformBlockSpacing(
        draft.paragraph.margin,
        DEFAULT_PARAGRAPH_MARGIN,
        next,
      );
    });
  }

  return (
    <div className="bg-card">
      <div className="flex items-center justify-between border-b border-rule px-4 py-3">
        <span className="eyebrow">主题细节</span>
        <button
          type="button"
          onClick={onReset}
          disabled={!dirty}
          className="inline-flex min-h-9 items-center px-1 text-[11px] text-muted transition hover:text-foreground disabled:opacity-40"
        >
          恢复原样
        </button>
      </div>

      <div className="px-4">
        <Group title="正文">
          <label className="col-span-2 block">
            <span className="mb-1 block text-[11px] text-ink-soft">字体</span>
            <select
              value={tokens.page.fontFamily ?? FONT_STACKS[0].value}
              onChange={(event) =>
                patch((draft) => {
                  draft.page.fontFamily = event.target.value;
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-[11px] outline-none focus:border-accent"
            >
              {FONT_STACKS.map((stack) => (
                <option key={stack.label} value={stack.value}>
                  {stack.label}
                </option>
              ))}
            </select>
          </label>

          <LengthInput
            label="字号"
            value={body.fontSize}
            onChange={(next) => onChange(applyBodyStyle(tokens, { fontSize: next }))}
          />
          <LengthInput
            label="行高"
            value={body.lineHeight}
            units={["", "px", "em", "rem"]}
            onChange={(next) => onChange(applyBodyStyle(tokens, { lineHeight: next }))}
          />
          <ColorInput
            label="文字颜色"
            value={body.color}
            onChange={(next) => onChange(applyBodyStyle(tokens, { color: next }))}
          />
          <ColorInput
            label="页面背景"
            value={tokens.page.background}
            onChange={(next) =>
              patch((draft) => {
                draft.page.background = next;
              })
            }
          />
        </Group>

        <Group title="标题">
          <LengthInput
            label="h1 字号"
            value={tokens.headings.h1.fontSize}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h1.fontSize = next;
              })
            }
          />
          <LengthInput
            label="h2 字号"
            value={tokens.headings.h2.fontSize}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h2.fontSize = next;
              })
            }
          />
          <LengthInput
            label="h3 字号"
            value={tokens.headings.h3.fontSize}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h3.fontSize = next;
              })
            }
          />
          <label className="block">
            <span className="mb-1 block text-[11px] text-ink-soft">h2 字重</span>
            <select
              value={tokens.headings.h2.fontWeight ?? "700"}
              onChange={(event) =>
                patch((draft) => {
                  draft.headings.h2.fontWeight = event.target.value;
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-[11px] outline-none focus:border-accent"
            >
              {FONT_WEIGHTS.map((weight) => (
                <option key={weight} value={weight}>
                  {weight}
                </option>
              ))}
            </select>
          </label>
          <ColorInput
            label="标题颜色"
            value={tokens.headings.h2.color}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h1.color = next;
                draft.headings.h2.color = next;
                draft.headings.h3.color = next;
              })
            }
          />
          <LengthInput
            label="标题行高"
            value={tokens.headings.h2.lineHeight}
            units={["", "px", "em", "rem"]}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h2.lineHeight = next;
              })
            }
          />
        </Group>

        <Group title="段落">
          <label className="col-span-2 block">
            <span className="mb-1 block text-[11px] text-ink-soft">段间距</span>
            <LengthInput
              label=""
              value={blockSpacing}
              onChange={patchBlockSpacing}
            />
            <span className="mt-1 block text-[10px] leading-4 text-muted">
              相邻段落之间的留白。渲染时转成 padding，不会被标题或列表的边距吃掉。
            </span>
          </label>
        </Group>

        <Group title="链接">
          <ColorInput
            label="链接颜色"
            value={tokens.link.color}
            onChange={(next) =>
              patch((draft) => {
                draft.link.color = next;
              })
            }
          />
        </Group>

        <Group title="引用">
          <ColorInput
            label="文字颜色"
            value={tokens.blockquote.color}
            onChange={(next) =>
              patch((draft) => {
                draft.blockquote.color = next;
              })
            }
          />
          <ColorInput
            label="背景"
            value={tokens.blockquote.background}
            onChange={(next) =>
              patch((draft) => {
                draft.blockquote.background = next;
              })
            }
          />
          <ColorInput
            label="左边框"
            value={quoteBorderColor(tokens.blockquote.borderLeft)}
            onChange={(next) =>
              patch((draft) => {
                draft.blockquote.borderLeft = `3px solid ${next}`;
              })
            }
          />
        </Group>

        <Group title="行内代码">
          <ColorInput
            label="背景"
            value={tokens.inlineCode.background}
            onChange={(next) =>
              patch((draft) => {
                draft.inlineCode.background = next;
              })
            }
          />
          <ColorInput
            label="文字颜色"
            value={tokens.inlineCode.color}
            onChange={(next) =>
              patch((draft) => {
                draft.inlineCode.color = next;
              })
            }
          />
        </Group>

        <Group title="代码块">
          <ColorInput
            label="背景"
            value={tokens.codeBlock.background}
            onChange={(next) =>
              patch((draft) => {
                draft.codeBlock.background = next;
              })
            }
          />
          <ColorInput
            label="文字颜色"
            value={tokens.codeBlock.color}
            onChange={(next) =>
              patch((draft) => {
                draft.codeBlock.color = next;
              })
            }
          />
          <LengthInput
            label="圆角"
            value={tokens.codeBlock.borderRadius}
            onChange={(next) =>
              patch((draft) => {
                draft.codeBlock.borderRadius = next;
              })
            }
          />
          <label className="block">
            <span className="mb-1 block text-[11px] text-ink-soft">外框</span>
            <select
              value={tokens.codeBlock.frame ?? "plain"}
              onChange={(event) =>
                patch((draft) => {
                  draft.codeBlock.frame =
                    event.target.value === "mac" ? "mac" : "plain";
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-[11px] outline-none focus:border-accent"
            >
              <option value="plain">普通</option>
              <option value="mac">Mac 窗口</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-ink-soft">语法高亮</span>
            <select
              value={tokens.codeBlock.highlight ?? "on"}
              onChange={(event) =>
                patch((draft) => {
                  draft.codeBlock.highlight =
                    event.target.value === "off" ? "off" : "on";
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-[11px] outline-none focus:border-accent"
            >
              <option value="on">开启（按背景自动配色）</option>
              <option value="off">关闭</option>
            </select>
          </label>
        </Group>
      </div>

      <p className="border-t border-line px-4 py-2.5 text-[10px] leading-4 text-muted">
        所有改动都要通过主题协议白名单校验，非法值会在预览时被拒绝。
      </p>
    </div>
  );
}

/** 从 `3px solid #d8d2c8` 里取颜色；取不到时回退到空串（交给色板兜底） */
function quoteBorderColor(border: string | undefined): string {
  if (!border || border === "none" || border === "0") return "";
  const match = border.match(/^\d+(?:\.\d+)?(?:px|em|rem)\s+(?:solid|dashed|dotted)\s+(.+)$/i);
  return match ? match[1].trim() : "";
}
