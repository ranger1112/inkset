import Link from "next/link";
import { notFound } from "next/navigation";
import { ThemeDownloadButton } from "@/components/ThemeDownloadButton";
import { ThemePreview } from "@/components/ThemePreview";
import { ChevronLeftIcon } from "@/components/icons";
import { prisma } from "@/lib/prisma";
import { renderMarkdown } from "@/lib/render";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import type { ThemeTokens } from "@/lib/theme-schema";

export const dynamic = "force-dynamic";

export default async function ThemeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const theme = await prisma.theme.findFirst({
    where: { slug, status: "published" },
  });

  if (!theme) notFound();

  const html = renderMarkdown(SAMPLE_MARKDOWN, theme.tokens as ThemeTokens, {
    mode: "wechat",
    breaks: true,
  });

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-ink-soft transition hover:text-accent"
      >
        <ChevronLeftIcon className="h-4 w-4" />
        返回画廊
      </Link>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        {/* 手机端先看信息，桌面端信息在右 */}
        <aside className="order-1 space-y-5 lg:order-2">
          <div className="rounded-frame border border-line bg-card p-6 shadow-soft">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-accent px-2.5 py-1 text-xs text-white">
                {theme.ownerType === "official" ? "官方" : "社区"}
              </span>
              <span className="font-mono text-xs text-muted">v{theme.version}</span>
              {theme.category ? (
                <span className="rounded-full border border-line px-2 py-1 text-xs text-ink-soft">
                  {theme.category}
                </span>
              ) : null}
            </div>

            <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight">
              {theme.name}
            </h1>
            <p className="mt-3 text-sm leading-7 text-ink-soft">
              {theme.description}
            </p>

            <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
              <MetaCell label="价格" value={theme.price === 0 ? "免费" : `¥${(theme.price / 100).toFixed(2)}`} />
              <MetaCell label="许可证" value={theme.license} />
              <MetaCell label="下载" value={theme.downloads} mono />
              <MetaCell label="收藏" value={theme.favorites} mono />
            </dl>

            <div className="mt-6">
              <ThemeDownloadButton slug={theme.slug} />
            </div>
            <p className="mt-3 text-xs leading-5 text-muted">
              下载后是一个 JSON 主题文件，可以导入任何支持该格式的排版工具。
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted">
              Tags
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {theme.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/?tag=${encodeURIComponent(tag)}`}
                  className="rounded-full border border-line bg-background px-3 py-1 text-xs text-ink-soft transition hover:border-accent hover:text-accent"
                >
                  {tag}
                </Link>
              ))}
            </div>
            <p className="mt-4 border-t border-line/70 pt-3 text-xs leading-5 text-muted">
              平台 <span className="font-mono text-ink-soft">{theme.platform}</span>
              {" · "}协议版本{" "}
              <span className="font-mono text-ink-soft">
                schema v{theme.schemaVersion}
              </span>
            </p>
          </div>
        </aside>

        <div className="order-2 rounded-frame border border-line bg-[#e9e4d9] p-5 shadow-soft sm:p-9 lg:order-1">
          <div className="mb-4 flex items-center justify-between px-1">
            <p className="text-xs font-medium uppercase tracking-[0.22em] text-ink-soft">
              Live Preview
            </p>
            <p className="text-xs text-muted">390px · 模拟手机阅读</p>
          </div>
          <ThemePreview html={html} />
        </div>
      </div>
    </div>
  );
}

function MetaCell({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | number;
  mono?: boolean;
}) {
  return (
    <div className="rounded-xl border border-line/80 bg-background/70 px-3.5 py-2.5">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd
        className={`mt-0.5 text-sm font-medium ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
