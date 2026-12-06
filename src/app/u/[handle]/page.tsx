import { notFound } from "next/navigation";
import { ThemeCard } from "@/components/ThemeCard";
import { getCreatorByHandle } from "@/lib/creators";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const creator = await getCreatorByHandle(handle);

  return {
    title: creator ? `${creator.name} · Inkset` : "创作者 · Inkset",
    description: creator
      ? `${creator.name} 在 Inkset 发布的 ${creator.themes.length} 套公众号排版主题。`
      : undefined,
  };
}

export default async function CreatorPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const creator = await getCreatorByHandle(handle);

  if (!creator) notFound();

  return (
    <div className="w-full px-6 pb-20 pt-10 sm:px-10 lg:px-16">
      <header className="border-b-2 border-rule pb-10">
        <div className="flex items-center gap-3">
          <span className="eyebrow">Creator · 创作者</span>
          <span className="h-px flex-1 bg-line" />
          <span className="eyebrow font-mono">@{creator.handle}</span>
        </div>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="display text-[clamp(2rem,6vw,3.4rem)] font-bold leading-[1.1] tracking-tight">
              {creator.name}
            </h1>
            <p className="mt-4 text-sm leading-7 text-ink-soft">
              {creator.themes.length > 0
                ? `发布了 ${creator.themes.length} 套主题。`
                : "还没有发布主题。"}
            </p>
          </div>

          {creator.themes.length > 0 ? (
            <dl className="flex shrink-0 gap-8 border-l border-line pl-6">
              <div>
                <dt className="eyebrow">主题</dt>
                <dd className="display mt-1 text-3xl font-bold leading-none">
                  {creator.themes.length}
                </dd>
              </div>
              <div>
                <dt className="eyebrow">总下载</dt>
                <dd className="display mt-1 text-3xl font-bold leading-none">
                  {creator.totalDownloads}
                </dd>
              </div>
              <div>
                <dt className="eyebrow">总收藏</dt>
                <dd className="display mt-1 text-3xl font-bold leading-none">
                  {creator.totalFavorites}
                </dd>
              </div>
            </dl>
          ) : null}
        </div>
      </header>

      {creator.themes.length === 0 ? (
        <div className="mt-10 border border-dashed border-line-strong px-6 py-16 text-center">
          <p className="display text-xl font-bold">还没有公开的作品</p>
          <p className="mt-2 text-sm text-muted">
            主题通过审核后会出现在这里。
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {creator.themes.map((theme, index) => (
            <ThemeCard
              key={theme.id}
              theme={theme}
              catalog={`No. ${String(index + 1).padStart(2, "0")}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
