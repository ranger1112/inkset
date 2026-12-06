import Link from "next/link";
import { notFound } from "next/navigation";
import { ThemeDownloadButton } from "@/components/ThemeDownloadButton";
import { ThemeFavoriteButton } from "@/components/ThemeFavoriteButton";
import { ThemePreview } from "@/components/ThemePreview";
import { ChevronLeftIcon } from "@/components/icons";
import { prisma } from "@/lib/prisma";
import { renderMarkdown } from "@/lib/render";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import { parseTokensSafe } from "@/lib/theme-presentation";

export const dynamic = "force-dynamic";

const CATEGORY_LABELS: Record<string, string> = {
  minimal: "极简",
  tech: "技术",
  magazine: "杂志",
  warm: "暖色",
  dark: "暗色",
  other: "其他",
};

export default async function ThemeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const theme = await prisma.theme.findFirst({
    where: { slug, status: "published" },
    include: { owner: { select: { name: true, handle: true } } },
  });

  if (!theme) notFound();

  // 运行时校验 DB 里的 tokens；历史记录不匹配时退回默认样式而不是抛错
  const html = renderMarkdown(SAMPLE_MARKDOWN, parseTokensSafe(theme.tokens), {
    mode: "wechat",
    breaks: true,
  });

  return (
    <div className="w-full px-6 pb-20 pt-8 sm:px-10 lg:px-16">
      <div className="flex items-center justify-between border-b border-line pb-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 pr-2 text-xs text-ink-soft transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ChevronLeftIcon className="h-3.5 w-3.5" />
          返回索引
        </Link>
        <span className="eyebrow">主题档案 · {theme.slug}</span>
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <aside className="order-1 lg:order-2">
          <header>
            <div className="flex items-center gap-3">
              <span className="eyebrow !text-accent">
                {theme.ownerType === "official" ? "官方" : "社区"}
              </span>
              {theme.category ? (
                <span className="eyebrow">
                  {CATEGORY_LABELS[theme.category] ?? theme.category}
                </span>
              ) : null}
              <span className="h-px flex-1 bg-line" />
            </div>

            <h1 className="display mt-4 text-[clamp(1.9rem,5.5vw,2.5rem)] font-bold leading-[1.15] tracking-tight">
              {theme.name}
            </h1>
            <p className="mt-4 max-w-prose text-sm leading-7 text-ink-soft">
              {theme.description}
            </p>
          </header>

          <dl className="mt-8 divide-y divide-line border-y border-rule">
            <div className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="eyebrow">作者</dt>
              <dd className="text-sm font-medium">
                {theme.owner.handle ? (
                  <Link
                    href={`/u/${theme.owner.handle}`}
                    className="transition hover:text-accent"
                  >
                    {theme.owner.name}
                  </Link>
                ) : (
                  theme.owner.name
                )}
              </dd>
            </div>
            <Row label="价格" value={theme.price === 0 ? "免费" : `¥${(theme.price / 100).toFixed(2)}`} />
            <Row label="许可证" value={theme.license} />
            <Row label="版本" value={`v${theme.version}`} mono />
            <Row label="下载" value={theme.downloads} mono />
            <Row label="收藏" value={theme.favorites} mono />
            <Row label="平台" value={theme.platform} mono />
            <Row label="协议" value={`schema v${theme.schemaVersion}`} mono />
          </dl>

          <div className="mt-8 space-y-3">
            <Link
              href={`/typeset/${theme.slug}`}
              className="flex h-12 w-full items-center justify-between gap-2 border border-rule bg-accent px-5 text-sm font-medium text-background transition hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span>使用排版</span>
              <span aria-hidden className="font-mono text-xs opacity-80">
                {">"}
              </span>
            </Link>
            <ThemeDownloadButton slug={theme.slug} />
            <ThemeFavoriteButton slug={theme.slug} initialCount={theme.favorites} />
            <p className="text-xs leading-5 text-muted">
              下载后是一个 JSON 主题文件，可导入任何支持该格式的排版工具。
            </p>
          </div>

          <div className="mt-8">
            <p className="eyebrow">标签</p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
              {theme.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/?tag=${encodeURIComponent(tag)}`}
                  className="inline-flex min-h-11 items-center border border-line px-2.5 text-xs text-ink-soft transition hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {tag}
                </Link>
              ))}
            </div>
          </div>
        </aside>

        <div className="order-2 lg:order-1">
          <div className="flex items-center justify-between border-b border-rule pb-2">
            <span className="eyebrow">实样预览</span>
            <span className="eyebrow">390px 手机宽度</span>
          </div>
          <div className="mt-5 bg-[#e8e3d7] p-5 sm:p-9">
            <ThemePreview html={html} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | number;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="eyebrow">{label}</dt>
      <dd className={`text-sm font-medium ${mono ? "font-mono text-xs" : ""}`}>
        {value}
      </dd>
    </div>
  );
}
