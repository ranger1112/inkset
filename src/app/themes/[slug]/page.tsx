import Link from "next/link";
import { notFound } from "next/navigation";
import { ThemeDownloadButton } from "@/components/ThemeDownloadButton";
import { ThemePreview } from "@/components/ThemePreview";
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
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      <Link href="/" className="text-sm text-muted transition hover:text-accent">
        ← 返回画廊
      </Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="rounded-3xl border border-line bg-[#e9e5dd] p-6 sm:p-10">
          <ThemePreview html={html} />
        </div>

        <aside className="space-y-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-accent px-2.5 py-1 text-xs text-white">
                {theme.ownerType === "official" ? "官方" : "社区"}
              </span>
              <span className="text-xs text-muted">v{theme.version}</span>
            </div>
            <h1 className="mt-3 text-3xl font-bold leading-tight">{theme.name}</h1>
            <p className="mt-3 text-sm leading-7 text-muted">{theme.description}</p>
          </div>

          <div className="rounded-2xl border border-line bg-card p-5 text-sm shadow-sm">
            <dl className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">价格</dt>
                <dd className="font-medium">
                  {theme.price === 0
                    ? "免费"
                    : `¥${(theme.price / 100).toFixed(2)}`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">许可证</dt>
                <dd>{theme.license}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">下载</dt>
                <dd>{theme.downloads}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">平台</dt>
                <dd>{theme.platform}</dd>
              </div>
            </dl>

            <div className="mt-5">
              <ThemeDownloadButton slug={theme.slug} />
            </div>
            <p className="mt-3 text-xs leading-5 text-muted">
              下载后是一个 JSON 主题文件，可以导入任何支持该主题格式的排版工具。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {theme.tags.map((tag) => (
              <Link
                key={tag}
                href={`/?tag=${encodeURIComponent(tag)}`}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-muted transition hover:border-accent hover:text-accent"
              >
                {tag}
              </Link>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
