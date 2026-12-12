import Link from "next/link";
import { HeartIcon } from "@/components/icons";
import { accentOfPreview, borderColorOf } from "@/lib/theme-presentation";
import type { PreviewTokens } from "@/lib/theme-preview";

type ThemeCardTheme = {
  slug: string;
  name: string;
  description: string;
  tags: string[];
  category?: string | null;
  version: string;
  ownerType?: string;
  favorites: number;
  preview: PreviewTokens;
  owner?: { name: string; handle: string | null } | null;
};

const CATEGORY_LABELS: Record<string, string> = {
  minimal: "极简",
  tech: "技术",
  magazine: "杂志",
  warm: "暖色",
  dark: "暗色",
  other: "其他",
};

export function ThemeCard({
  theme,
  catalog,
}: {
  theme: ThemeCardTheme;
  catalog: string;
}) {
  // 列表接口只下发卡片用到的 token 子集，避免整页携带完整主题 JSON
  const preview = theme.preview;
  const accent = accentOfPreview(preview);
  const quoteBorder = borderColorOf(preview.blockquote.borderLeft) ?? accent;
  const headingBorder =
    preview.headings.h2.borderLeft &&
    !/^(none|0)$/i.test(preview.headings.h2.borderLeft.trim())
      ? preview.headings.h2.borderLeft
      : undefined;
  // 样张按真实主题字号缩放，卡片里既保留字体气质，又不会大到溢出。
  const scale = (value: string | undefined, factor: number, fallback: string) => {
    const match = (value ?? "").match(/^(-?\d+(?:\.\d+)?)(px|em|rem)?$/);
    if (!match) return fallback;
    return `${Number(match[1]) * factor}${match[2] ?? ""}`;
  };
  const bodySize = scale(preview.page.fontSize, 0.78, "12.5px");
  const headingSize = scale(preview.headings.h2.fontSize, 0.86, "19px");

  return (
    <article className="group flex flex-col">
      <div className="flex items-baseline justify-between border-b border-rule pb-2">
        <span className="font-mono text-[11px] font-semibold tracking-[0.14em] text-foreground">
          {catalog}
        </span>
        <span className="eyebrow !text-[10px]">
          {theme.owner?.handle ? (
            <Link
              href={`/u/${theme.owner.handle}`}
              className="transition hover:text-accent"
            >
              {theme.owner.name}
            </Link>
          ) : (
            <>{theme.ownerType === "community" ? "社区" : "官方"}</>
          )}{" "}
          · v{theme.version}
        </span>
      </div>

      {/* 样张：用主题自身 tokens 渲染 */}
      <Link
        href={`/typeset/${theme.slug}`}
        className="relative mt-3 block overflow-hidden border border-line/70 transition duration-300 group-hover:border-line-strong"
        aria-label={`使用 ${theme.name} 排版`}
      >
        <div
          aria-hidden
          className="relative p-5 transition duration-300 group-hover:saturate-[1.03]"
          style={{
            background: preview.page.background,
            color: preview.page.color,
            fontFamily: preview.page.fontFamily,
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className="text-[11px] font-medium tracking-[0.18em] uppercase"
              style={{ color: accent }}
            >
              {theme.category ? CATEGORY_LABELS[theme.category] ?? theme.category : "主题"}
            </span>
            <span
              className="font-mono text-[11px]"
              style={{ opacity: 0.45, color: preview.page.color }}
            >
              {theme.slug}
            </span>
          </div>

          {/* 所有卡片用同一段示例内容，方便横向比较排版差异 */}
          <div
            className="mt-4"
            style={{
              borderLeft: headingBorder,
              paddingLeft: headingBorder ? "0.6rem" : undefined,
            }}
          >
            <p
              className="font-semibold leading-snug"
              style={{ fontSize: headingSize, color: preview.page.color }}
            >
              把复杂的事，写简单。
            </p>
            <p
              className="mt-1.5"
              style={{
                fontSize: bodySize,
                lineHeight: preview.page.lineHeight ?? 1.7,
                opacity: 0.78,
              }}
            >
              好的排版，让读者忘记排版本身。
            </p>
          </div>

          <div
            className="mt-3.5 p-2.5"
            style={{ background: preview.codeBlock.background }}
          >
            <code
              className="block truncate font-mono text-[10px] leading-5"
              style={{ color: preview.codeBlock.color, opacity: 0.72 }}
            >
              const theme = &quot;paper&quot;;
            </code>
          </div>

          <div
            className="mt-3.5 border-l-2 pl-2.5 text-[11px] leading-5"
            style={{
              borderColor: quoteBorder,
              color: preview.blockquote.color,
            }}
          >
            先让内容站住，再让形式发光。
          </div>

          <div className="mt-3.5 flex items-center gap-1.5">
            {[
              preview.page.background,
              preview.page.color,
              accent,
              preview.inlineCode.color,
              preview.codeBlock.background,
            ].map((color, index) => (
              <span
                key={`${color}-${index}`}
                className="h-2.5 w-2.5 border border-black/10"
                style={{ background: color }}
              />
            ))}
          </div>
        </div>
      </Link>

      <div className="mt-4 flex flex-1 flex-col">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="display text-xl font-bold leading-snug">
            <Link
              href={`/typeset/${theme.slug}`}
              className="inline-flex min-h-11 items-center transition hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {theme.name}
            </Link>
          </h2>
        </div>
        <p className="mt-2 line-clamp-2 text-sm leading-6 text-ink-soft">
          {theme.description}
        </p>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {theme.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="text-[11px]">
                {tag}
              </span>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-3 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1">
              <HeartIcon className="h-3 w-3" />
              {theme.favorites}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
