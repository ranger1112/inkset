import Link from "next/link";
import type { ThemeTokens } from "@/lib/theme-schema";

type ThemeCardTheme = {
  slug: string;
  name: string;
  description: string;
  tags: string[];
  category?: string | null;
  version: string;
  downloads: number;
  tokens: unknown;
};

export function ThemeCard({ theme }: { theme: ThemeCardTheme }) {
  const tokens = theme.tokens as ThemeTokens;
  const accent =
    tokens.headings.h2.borderLeft?.split(" ").pop() ||
    tokens.link.color ||
    "#2f6f68";

  return (
    <Link
      href={`/themes/${theme.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div
        className="p-5"
        style={{ background: tokens.page.background, color: tokens.page.color }}
      >
        <div className="flex items-center gap-2">
          <span className="h-3 w-1 rounded-full" style={{ background: accent }} />
          <span
            className="text-[10px] uppercase tracking-[0.2em]"
            style={{ color: tokens.page.color, opacity: 0.5 }}
          >
            Preview
          </span>
        </div>

        <div
          className="mt-3 text-lg font-bold leading-snug"
          style={{ color: tokens.headings.h1.color, fontFamily: tokens.page.fontFamily }}
        >
          {theme.name}
        </div>

        <div className="mt-3 space-y-1.5">
          <div className="h-1.5 w-11/12 rounded" style={{ background: tokens.page.color, opacity: 0.18 }} />
          <div className="h-1.5 w-9/12 rounded" style={{ background: tokens.page.color, opacity: 0.12 }} />
        </div>

        <div
          className="mt-3 p-2.5"
          style={{
            background: tokens.codeBlock.background,
            borderRadius: tokens.codeBlock.borderRadius,
          }}
        >
          <div className="h-1.5 w-2/3 rounded" style={{ background: tokens.codeBlock.color, opacity: 0.35 }} />
          <div className="mt-1.5 h-1.5 w-1/2 rounded" style={{ background: tokens.codeBlock.color, opacity: 0.2 }} />
        </div>

        <div
          className="mt-3 border-l-2 pl-2 text-[10px]"
          style={{
            borderColor: tokens.blockquote.borderLeft?.split(" ").pop() || accent,
            color: tokens.blockquote.color,
            background: tokens.blockquote.background,
          }}
        >
          引用样式预览
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-semibold">{theme.name}</h2>
          <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] text-muted">
            v{theme.version}
          </span>
        </div>
        <p className="line-clamp-2 text-sm leading-6 text-muted">{theme.description}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-xs text-muted">
          <div className="flex flex-wrap gap-1.5">
            {theme.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="rounded-full bg-[#f1eee7] px-2 py-0.5">
                {tag}
              </span>
            ))}
          </div>
          <span className="shrink-0">{theme.downloads} 次下载</span>
        </div>
      </div>
    </Link>
  );
}
