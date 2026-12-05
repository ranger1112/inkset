import Link from "next/link";
import { DownloadIcon, HeartIcon } from "@/components/icons";
import {
  accentOf,
  borderColorOf,
  parseTokensSafe,
} from "@/lib/theme-presentation";

type ThemeCardTheme = {
  slug: string;
  name: string;
  description: string;
  tags: string[];
  category?: string | null;
  version: string;
  ownerType?: string;
  downloads: number;
  favorites: number;
  tokens: unknown;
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
  // 历史记录可能不符合当前 schema：解析失败时退回默认样式，避免整卡崩溃
  const tokens = parseTokensSafe(theme.tokens);
  const accent = accentOf(tokens);
  const quoteBorder = borderColorOf(tokens.blockquote.borderLeft) ?? accent;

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
        href={`/themes/${theme.slug}`}
        className="relative mt-3 block overflow-hidden border border-line/70 transition duration-300 group-hover:border-line-strong"
        aria-label={`预览 ${theme.name}`}
      >
        <div
          aria-hidden
          className="relative p-5 transition duration-300 group-hover:saturate-[1.03]"
          style={{ background: tokens.page.background, color: tokens.page.color }}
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
              style={{ opacity: 0.45, color: tokens.page.color }}
            >
              {theme.slug}
            </span>
          </div>

          <div className="mt-4 space-y-1.5">
            <div
              className="h-2 w-4/5 rounded-sm"
              style={{ background: tokens.page.color, opacity: 0.28 }}
            />
            <div
              className="h-2 w-3/5 rounded-sm"
              style={{ background: tokens.page.color, opacity: 0.14 }}
            />
          </div>

          <div
            className="mt-3.5 p-2.5"
            style={{ background: tokens.codeBlock.background }}
          >
            <div
              className="h-1.5 w-2/3"
              style={{ background: tokens.codeBlock.color, opacity: 0.4 }}
            />
            <div
              className="mt-1.5 h-1.5 w-1/2"
              style={{ background: tokens.codeBlock.color, opacity: 0.22 }}
            />
            <div
              className="mt-1.5 h-1.5 w-[38%]"
              style={{ background: tokens.codeBlock.color, opacity: 0.14 }}
            />
          </div>

          <div
            className="mt-3.5 border-l-2 pl-2.5 text-[11px] leading-5"
            style={{
              borderColor: quoteBorder,
              color: tokens.blockquote.color,
            }}
          >
            好的排版，让读者忘记排版本身。
          </div>

          <div className="mt-3.5 flex items-center gap-1.5">
            {[
              tokens.page.background,
              tokens.page.color,
              accent,
              tokens.inlineCode.color,
              tokens.codeBlock.background,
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
              href={`/themes/${theme.slug}`}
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
              <DownloadIcon className="h-3 w-3" />
              {theme.downloads}
            </span>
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
