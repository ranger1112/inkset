import Link from "next/link";
import { Studio } from "@/components/Studio";
import { ChevronLeftIcon } from "@/components/icons";
import { listPublishedThemes } from "@/lib/theme-queries";
import type { ThemeTokens } from "@/lib/theme-schema";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "在线排版 · ThemeDock",
  description: "选一套主题，把 Markdown 排版成可直接粘贴进公众号的富文本。",
};

export default async function StudioPage() {
  let themes: { slug: string; name: string; category: string | null; tokens: ThemeTokens }[] = [];
  let dbError = false;

  try {
    const result = await listPublishedThemes({ pageSize: 100 });
    themes = result.themes.map((theme) => ({
      slug: theme.slug,
      name: theme.name,
      category: theme.category,
      tokens: theme.tokens as ThemeTokens,
    }));
  } catch {
    dbError = true;
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-20 pt-8">
      <div className="flex items-center justify-between border-b border-line pb-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 pr-2 text-xs text-ink-soft transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ChevronLeftIcon className="h-3.5 w-3.5" />
          返回画廊
        </Link>
        <span className="eyebrow">在线排版 · Studio</span>
      </div>

      <header className="mt-8 border-b-2 border-rule pb-6">
        <h1 className="display text-[clamp(1.9rem,5.5vw,2.5rem)] font-bold leading-[1.15] tracking-tight">
          写，然后<span className="text-accent">带走</span>。
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-7 text-ink-soft">
          左边写 Markdown，右边实时预览。选一套主题，一键复制富文本，直接粘进公众号后台。
        </p>
      </header>

      {dbError ? (
        <div className="mt-6 border border-[#dcc3a0] bg-[#faf1e3] p-5 text-sm">
          数据库还没连上，主题列表不可用。
        </div>
      ) : null}

      <div className="mt-8">
        <Studio themes={themes} />
      </div>
    </div>
  );
}
