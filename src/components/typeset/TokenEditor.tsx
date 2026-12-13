"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { IconButton } from "@/components/IconButton";
import { LengthInput } from "@/components/LengthInput";
import { RegionSpacingEditor } from "@/components/RegionSpacingEditor";
import {
  FilterIcon,
  ListIcon,
  PanelRightIcon,
  RotateCcwIcon,
} from "@/components/icons";
import { applyBodyStyle, resolveBodyStyle } from "@/lib/body-style";
import {
  diffStyleFields,
  resetStyleField,
  STYLE_GROUP_LABELS,
  type StyleDiff,
} from "@/lib/style-diff";
import {
  getRecentColorsServerSnapshot,
  getRecentColorsSnapshot,
  parseRecentColors,
  rememberColor,
  subscribeRecentColors,
} from "@/lib/recent-colors";
import { isThemeColor, type ThemeTokens } from "@/lib/theme-schema";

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

const FONT_WEIGHTS = [
  { value: "normal", label: "常规" },
  { value: "bold", label: "加粗" },
  { value: "500", label: "中等" },
  { value: "600", label: "半粗" },
  { value: "700", label: "粗体" },
  { value: "800", label: "特粗" },
  { value: "900", label: "超粗" },
];

export type TokenGroup =
  | "body"
  | "headings"
  | "spacing"
  | "link"
  | "blockquote"
  | "inlineCode"
  | "codeBlock";

type Props = {
  tokens: ThemeTokens;
  /** 当前主题 / 已保存风格的基准值，用来计算「已修改」差异。 */
  baseTokens: ThemeTokens;
  onChange: (next: ThemeTokens, options?: { forceHistory?: boolean }) => void;
  /** 把某一组恢复到当前风格基准值。 */
  onResetGroup?: (group: TokenGroup) => void;
  /** 每组的已修改状态：用来显示重置入口。 */
  changedGroups?: Partial<Record<TokenGroup, boolean>>;
  /** xl 宽屏收起第三栏；收起后由网格边缘的拉手重新展开。 */
  onCollapse?: () => void;
};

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
  // 草稿允许暂时不合法，只有通过协议校验才回传；预览不会因为打错一个字消失。
  const [draft, setDraft] = useState(value ?? "");
  const [synced, setSynced] = useState(value);
  const recentRaw = useSyncExternalStore(
    subscribeRecentColors,
    getRecentColorsSnapshot,
    getRecentColorsServerSnapshot,
  );
  const recents = parseRecentColors(recentRaw);
  if (value !== synced) {
    setSynced(value);
    setDraft(value ?? "");
  }
  // 空串是编辑中的过渡态（例如清空重输），不算错误；失焦后回退到旧值。
  const valid = draft.trim() === "" || isThemeColor(draft);
  // 只有 #rrggbb 能直接填进 <input type="color">，其它写法给个白色兜底
  const swatch = /^#[0-9a-fA-F]{6}$/.test(value ?? "") ? value! : "#ffffff";

  return (
    <div className="block">
      <span className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-xs text-ink-soft">{label}</span>
        {hint ? <span className="text-[11px] text-muted">{hint}</span> : null}
      </span>
      <div
        className={`flex items-stretch border bg-background ${
          valid ? "border-line" : "border-red-400"
        }`}
      >
        <input
          type="color"
          value={swatch}
          onChange={(event) => {
            onChange(event.target.value);
            rememberColor(event.target.value);
          }}
          aria-label={`${label}颜色`}
          className="h-10 w-10 shrink-0 cursor-pointer border-0 bg-transparent p-1"
        />
        <input
          type="text"
          value={draft}
          aria-label={`${label}色值`}
          aria-invalid={!valid}
          onChange={(event) => {
            const next = event.target.value;
            const trimmed = next.trim();
            setDraft(next);
            // 协议层不会 trim：粘贴进来的首尾空格在这里统一去掉，
            // 保证字段、最近颜色、持久化和预览拿到同一个值。
            if (isThemeColor(trimmed)) onChange(trimmed);
          }}
          onBlur={() => {
            const trimmed = draft.trim();
            if (isThemeColor(trimmed)) {
              if (trimmed !== draft) setDraft(trimmed);
              rememberColor(trimmed);
            } else {
              setDraft(value ?? "");
            }
          }}
          className="h-10 min-w-0 flex-1 border-l border-line bg-transparent px-2 font-mono text-xs outline-none focus:border-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        />
      </div>
      {!valid ? (
        <span role="alert" className="mt-1 block text-[11px] leading-4 text-red-600">
          颜色格式不合法，预览保留上一次有效值
        </span>
      ) : null}
      {recents.length ? (
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {recents.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`使用最近颜色 ${color}`}
              title={color}
              onClick={() => {
                setDraft(color);
                onChange(color);
                rememberColor(color);
              }}
              className="h-5 w-5 border border-line transition hover:border-rule"
              style={{ background: color }}
            />
          ))}
        </span>
      ) : null}
    </div>
  );
}

function Group({
  title,
  group,
  children,
  defaultOpen = true,
  modified = false,
  onReset,
}: {
  title: string;
  group?: TokenGroup;
  children: React.ReactNode;
  defaultOpen?: boolean;
  modified?: boolean;
  onReset?: () => void;
}) {
  return (
    <details
      open={defaultOpen}
      data-style-group={group}
      className="border-b border-line py-1 last:border-b-0"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-[13px] font-medium text-ink-soft [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {title}
          {modified && !onReset ? (
            <span
              aria-label="已修改"
              title="已修改"
              className="h-1.5 w-1.5 rounded-full bg-accent"
            />
          ) : null}
        </span>
        <span className="flex items-center gap-1">
          {modified && onReset ? (
            <button
              type="button"
              aria-label={`重置${title}`}
              title={`重置${title}`}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onReset();
              }}
              className="grid h-6 w-6 place-items-center text-accent transition hover:text-accent-strong"
            >
              <RotateCcwIcon className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <span aria-hidden className="text-[10px] text-muted">
            ▾
          </span>
        </span>
      </summary>
      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-3 pb-3">
        {children}
      </div>
    </details>
  );
}

export function TokenEditor({
  tokens,
  baseTokens,
  onChange,
  onResetGroup,
  changedGroups,
  onCollapse,
}: Props) {
  const [mode, setMode] = useState<"all" | "modified">("all");
  const allRef = useRef<HTMLButtonElement>(null);
  const modifiedRef = useRef<HTMLButtonElement>(null);
  const diffRef = useRef<HTMLDivElement>(null);
  const diffs = useMemo(() => diffStyleFields(tokens, baseTokens), [tokens, baseTokens]);

  function patch(fn: (draft: ThemeTokens) => void) {
    // 结构化克隆一层，避免直接改父组件持有的对象
    const next = JSON.parse(JSON.stringify(tokens)) as ThemeTokens;
    fn(next);
    onChange(next);
  }

  function resetField(diff: StyleDiff, index: number) {
    onChange(resetStyleField(tokens, baseTokens, diff.field.id), {
      forceHistory: true,
    });
    // 恢复后当前行会消失：焦点移到下一条，没有下一条就回到筛选按钮。
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const buttons = diffRef.current?.querySelectorAll<HTMLButtonElement>(
          "[data-reset-field]",
        );
        const next = buttons?.[Math.min(index, (buttons?.length ?? 0) - 1)];
        (next ?? modifiedRef.current ?? allRef.current)?.focus();
      });
    });
  }

  // 正文字号 / 行高 / 颜色真正生效的是「段落合成值」，
  // 直接读 page.* 会拿到被 paragraph 覆盖掉的假值
  const body = resolveBodyStyle(tokens);
  const unitlessLineHeight =
    body.lineHeight && /^\d+(?:\.\d+)?$/.test(body.lineHeight)
      ? Number(body.lineHeight)
      : null;

  return (
    <div className="bg-card">
      <div className="sticky top-0 z-10 border-b border-line bg-card/95 px-4 py-2 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="样式属性范围"
            className="flex items-stretch border border-line text-xs"
          >
            <button
              ref={allRef}
              type="button"
              data-style-mode="all"
              aria-label="全部属性"
              title="全部属性"
              aria-pressed={mode === "all"}
              onClick={() => setMode("all")}
              className={`inline-flex h-8 w-8 items-center justify-center transition ${
                mode === "all"
                  ? "bg-foreground text-background"
                  : "text-ink-soft hover:bg-card hover:text-foreground"
              }`}
            >
              <ListIcon className="h-4 w-4" />
            </button>
            <span className="w-px bg-line" />
            <button
              ref={modifiedRef}
              type="button"
              data-style-mode="modified"
              aria-label={`只看已修改，共 ${diffs.length} 项`}
              title="只看已修改"
              aria-pressed={mode === "modified"}
              onClick={() => setMode("modified")}
              className={`relative inline-flex h-8 w-8 items-center justify-center transition ${
                mode === "modified"
                  ? "bg-foreground text-background"
                  : "text-ink-soft hover:bg-card hover:text-foreground"
              }`}
            >
              <FilterIcon className="h-4 w-4" />
              {diffs.length ? (
                <span
                  aria-hidden
                  className="absolute -right-1 -top-1 min-w-4 border border-card bg-accent px-1 text-center font-mono text-[9px] leading-4 text-background"
                >
                  {diffs.length}
                </span>
              ) : null}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-muted sm:inline">
              按当前主题原值计算
            </span>
            {onCollapse ? (
              <span className="hidden xl:inline-flex">
                <IconButton
                  id="style-collapse"
                  size="sm"
                  variant="ghost"
                  onClick={onCollapse}
                  label="收起样式面板"
                  hint="收起样式面板，把宽度让给正文和预览"
                >
                  <PanelRightIcon className="h-4 w-4" />
                </IconButton>
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {mode === "modified" ? (
        <div ref={diffRef}>
          {diffs.length ? (
            diffs.map((diff, index) => {
              const firstOfGroup =
                index === 0 || diffs[index - 1].field.group !== diff.field.group;
              return (
                <div key={diff.field.id}>
                  {firstOfGroup ? (
                    <p className="eyebrow px-4 pt-3">
                      {STYLE_GROUP_LABELS[diff.field.group]}
                    </p>
                  ) : null}
                  <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                    <div className="min-w-0">
                      <p className="text-xs text-ink-soft">{diff.field.label}</p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                        <span className="line-through decoration-line-strong">
                          {diff.from}
                        </span>
                        <span aria-hidden> → </span>
                        <span className="text-foreground">{diff.to}</span>
                      </p>
                    </div>
                    <IconButton
                      size="sm"
                      data-reset-field={diff.field.id}
                      label={`恢复${diff.field.label}`}
                      hint={`恢复${diff.field.label}到主题原值`}
                      onClick={() => resetField(diff, index)}
                    >
                      <RotateCcwIcon className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium">当前使用主题原样</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                改动任意属性后，这里只列出与主题原值不同的项。
              </p>
              <button
                type="button"
                onClick={() => setMode("all")}
                className="mt-4 min-h-9 border border-rule px-3 text-xs text-ink-soft transition hover:text-foreground"
              >
                查看全部属性
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="px-4">
          <Group
            title="正文"
            group="body"
          modified={changedGroups?.body}
          onReset={onResetGroup ? () => onResetGroup("body") : undefined}
        >
          <label className="col-span-2 block">
            <span className="mb-1 block text-xs text-ink-soft">字体</span>
            <select
              value={tokens.page.fontFamily ?? FONT_STACKS[0].value}
              onChange={(event) =>
                patch((draft) => {
                  draft.page.fontFamily = event.target.value;
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              {FONT_STACKS.map((stack) => (
                <option key={stack.label} value={stack.value}>
                  {stack.label}
                </option>
              ))}
            </select>
          </label>

          <LengthInput
            syncKey={tokens}
            label="字号"
            value={body.fontSize}
            onChange={(next) => onChange(applyBodyStyle(tokens, { fontSize: next }))}
          />
          <div className="block">
            <LengthInput
              syncKey={tokens}
              label="行高"
              value={body.lineHeight}
              units={["", "px", "em", "rem"]}
              onChange={(next) => onChange(applyBodyStyle(tokens, { lineHeight: next }))}
            />
            {unitlessLineHeight !== null ? (
              <div className="mt-2 flex items-center gap-2">
                <span className="font-mono text-[10px] text-muted">1.2</span>
                <input
                  type="range"
                  min={1.2}
                  max={3}
                  step={0.05}
                  value={Math.min(3, Math.max(1.2, unitlessLineHeight))}
                  onChange={(event) =>
                    onChange(
                      applyBodyStyle(tokens, { lineHeight: event.target.value }),
                    )
                  }
                  aria-label="正文行高滑块"
                  className="h-1 min-w-0 flex-1 cursor-pointer appearance-none bg-line accent-accent"
                />
                <span className="font-mono text-[10px] text-muted">3.0</span>
              </div>
            ) : null}
          </div>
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

        <Group
          title="标题"
          group="headings"
          modified={changedGroups?.headings}
          onReset={onResetGroup ? () => onResetGroup("headings") : undefined}
        >
          <LengthInput
            syncKey={tokens}
            label="一级标题字号"
            value={tokens.headings.h1.fontSize}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h1.fontSize = next;
              })
            }
          />
          <LengthInput
            syncKey={tokens}
            label="二级标题字号"
            value={tokens.headings.h2.fontSize}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h2.fontSize = next;
              })
            }
          />
          <LengthInput
            syncKey={tokens}
            label="三级标题字号"
            value={tokens.headings.h3.fontSize}
            onChange={(next) =>
              patch((draft) => {
                draft.headings.h3.fontSize = next;
              })
            }
          />
          <label className="block">
            <span className="mb-1 block text-xs text-ink-soft">二级标题字重</span>
            <select
              value={tokens.headings.h2.fontWeight ?? "700"}
              onChange={(event) =>
                patch((draft) => {
                  draft.headings.h2.fontWeight = event.target.value;
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              {FONT_WEIGHTS.map((weight) => (
                <option key={weight.value} value={weight.value}>
                  {weight.label}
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
            syncKey={tokens}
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

        <Group
          title="区域间距"
          group="spacing"
          modified={changedGroups?.spacing}
          onReset={onResetGroup ? () => onResetGroup("spacing") : undefined}
        >
          <div className="col-span-2">
            <RegionSpacingEditor tokens={tokens} onChange={onChange} />
          </div>
        </Group>

        <Group
          title="链接"
          group="link"
          defaultOpen={false}
          modified={changedGroups?.link}
          onReset={onResetGroup ? () => onResetGroup("link") : undefined}
        >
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

        <Group
          title="引用"
          group="blockquote"
          defaultOpen={false}
          modified={changedGroups?.blockquote}
          onReset={onResetGroup ? () => onResetGroup("blockquote") : undefined}
        >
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

        <Group
          title="行内代码"
          group="inlineCode"
          defaultOpen={false}
          modified={changedGroups?.inlineCode}
          onReset={onResetGroup ? () => onResetGroup("inlineCode") : undefined}
        >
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

        <Group
          title="代码块"
          group="codeBlock"
          defaultOpen={false}
          modified={changedGroups?.codeBlock}
          onReset={onResetGroup ? () => onResetGroup("codeBlock") : undefined}
        >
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
            syncKey={tokens}
            label="圆角"
            value={tokens.codeBlock.borderRadius}
            onChange={(next) =>
              patch((draft) => {
                draft.codeBlock.borderRadius = next;
              })
            }
          />
          <label className="block">
            <span className="mb-1 block text-xs text-ink-soft">外框</span>
            <select
              value={tokens.codeBlock.frame ?? "plain"}
              onChange={(event) =>
                patch((draft) => {
                  draft.codeBlock.frame =
                    event.target.value === "mac" ? "mac" : "plain";
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              <option value="plain">普通</option>
              <option value="mac">Mac 窗口</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-ink-soft">语法高亮</span>
            <select
              value={tokens.codeBlock.highlight ?? "on"}
              onChange={(event) =>
                patch((draft) => {
                  draft.codeBlock.highlight =
                    event.target.value === "off" ? "off" : "on";
                })
              }
              className="h-10 w-full border border-line bg-background px-2 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              <option value="on">开启（按背景自动配色）</option>
              <option value="off">关闭</option>
            </select>
          </label>
        </Group>
        </div>
      )}

      <p className="border-t border-line px-4 py-2.5 text-[11px] leading-4 text-muted">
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
