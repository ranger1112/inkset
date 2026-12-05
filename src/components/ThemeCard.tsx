import Link from "next/link";
import { DownloadIcon, HeartIcon } from "@/components/icons";
import type { ThemeTokens } from "@/lib/theme-schema";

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
};

const CATEGORY_LABELS: Record<string, string> = {
  minimal: "极简",
  tech: "技术",
  magazine: "杂志",
  warm: "暖色",
  dark: "暗色",
  other: "其他",
};

export function ThemeCard({ theme }: { theme: ThemeCardTheme }) {
  const tokens = theme.tokens as ThemeTokens;
  const accent =
    tokens.headings.h2.borderLeft?.split(" ").pop() ||
    tokens.link.color ||
    "#2f6f68";
  const quoteBorder = tokens.blockquote.borderLeft?.split(" ").pop() || accent;

  return (
    <Link
      href={`/themes/${theme.slug}`}
      className="group flex flex-col overflow-hidden rounded-card border border-line bg-card shadow-soft transition duration-300 hover:-translate-y-1 hover:border-line-strong hover:shadow-lift"
    >
      {/* 主题样张：用主题自己的 tokens 画，不重复标题 */}
      <div
        aria-hidden
        className="relative overflow-hidden p-5 transition duration-300 group-hover:saturate-[1.04]"
        style={{ background: tokens.page.background, color: tokens.page.color }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(120% 90% at 85% 0%, ${accent}14, transparent 60%)`,
          }}
        />

        <div className="relative flex items-center justify-between">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium tracking-[0.18em]"
            style={{ background: `${accent}18`, color: accent }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: accent }}
            />
            {theme.category
              ? CATEGORY_LABELS[theme.category] ?? theme.category
              : "主题"}
          </span>
          <span
            className="font-mono text-[10px] opacity-45"
            style={{ color: tokens.page.color }}
          >
            v{theme.version}
          </span>
        </div>

        <div className="relative mt-4 space-y-1.5">
          <div
            className="h-2 w-4/5 rounded-full opacity-30"
            style={{ background: tokens.page.color }}
          />
          <div
            className="h-2 w-3/5 rounded-full opacity-[0.18]"
            style={{ background: tokens.page.color }}
          />
        </div>

        <div
          className="relative mt-3.5 rounded-lg p-2.5"
          style={{ background: tokens.codeBlock.background }}
        >
          <div
            className="h-1.5 w-2/3 rounded-full opacity-40"
            style={{ background: tokens.codeBlock.color }}
          />
          <div
            className="mt-1.5 h-1.5 w-1/2 rounded-full opacity-25"
            style={{ background: tokens.codeBlock.color }}
          />
          <div
            className="mt-1.5 h-1.5 w-[38%] rounded-full opacity-[0.15]"
            style={{ background: tokens.codeBlock.color }}
          />
        </div>

        <div
          className="relative mt-3.5 border-l-2 pl-2.5 text-[11px] leading-5"
          style={{
            borderColor: quoteBorder,
            color: tokens.blockquote.color,
            background: tokens.blockquote.background,
          }}
        >
          引用样式预览
        </div>

        <div className="relative mt-3.5 flex items-center gap-1.5">
          {[
            tokens.page.background,
            tokens.page.color,
            accent,
            tokens.inlineCode.color,
            tokens.blockquote.background,
          ].map((color, index) => (
            <span
              key={`${color}-${index}`}
              className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10"
              style={{ background: color }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold leading-snug transition group-hover:text-accent-strong">
            {theme.name}
          </h2>
          <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] text-muted">
            {theme.ownerType === "community" ? "社区" : "官方"}
          </span>
        </div>
        <p className="line-clamp-2 text-sm leading-6 text-muted">
          {theme.description}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs text-muted">
          <div className="flex flex-wrap gap-1.5">
            {theme.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-[#f3efe6] px-2 py-0.5 text-[11px] text-ink-soft"
              >
                {tag}
              </span>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <DownloadIcon className="h-3.5 w-3.5" />
              {theme.downloads}
            </span>
            <span className="inline-flex items-center gap-1">
              <HeartIcon className="h-3.5 w-3.5" />
              {theme.favorites}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
