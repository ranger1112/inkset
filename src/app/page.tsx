import Link from "next/link";
import { ContinueDraftLink } from "@/components/ContinueDraftLink";
import { ThemeCard } from "@/components/ThemeCard";
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "@/components/icons";
import { listPublishedTags, listPublishedThemes } from "@/lib/theme-queries";

export const dynamic = "force-dynamic";

type GallerySearchParams = {
  q?: string;
  tag?: string;
  sort?: string;
  page?: string;
  pageSize?: string;
};

const SORTS = [
  { id: "new", label: "最新" },
  { id: "favorites", label: "最多收藏" },
];

const PAGE_LINKS = 5;

function buildQuery(params: GallerySearchParams, overrides: Record<string, string>) {
  const next = new URLSearchParams();
  if (params.q) next.set("q", params.q);
  if (params.tag) next.set("tag", params.tag);
  if (params.sort && params.sort !== "new") next.set("sort", params.sort);
  if (params.pageSize) next.set("pageSize", params.pageSize);
  for (const [key, value] of Object.entries(overrides)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  if (!("page" in overrides)) next.delete("page");
  const query = next.toString();
  return query ? `/?${query}` : "/";
}

function hrefWith(
  params: GallerySearchParams,
  key: "q" | "tag" | "sort",
  value: string,
) {
  return buildQuery(params, { [key]: value });
}

function pageWindow(current: number, totalPages: number) {
  const size = Math.min(PAGE_LINKS, totalPages);
  let start = Math.max(1, current - Math.floor(size / 2));
  if (start + size - 1 > totalPages) start = Math.max(1, totalPages - size + 1);
  return Array.from({ length: size }, (_, index) => start + index);
}

function catalogNumber(index: number) {
  return String(index + 1).padStart(2, "0");
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<GallerySearchParams>;
}) {
  const params = await searchParams;
  const q = params.q ?? "";
  const tag = params.tag ?? "";
  const sort = params.sort ?? "new";

  let result: Awaited<ReturnType<typeof listPublishedThemes>> = {
    themes: [],
    page: 1,
    pageSize: 0,
    total: 0,
    totalPages: 1,
  };
  let tags: string[] = [];
  let dbError = false;

  try {
    [result, tags] = await Promise.all([
      listPublishedThemes({
        q,
        tag,
        sort,
        page: params.page,
        pageSize: params.pageSize,
      }),
      listPublishedTags(),
    ]);
  } catch {
    dbError = true;
  }

  const { themes, total, totalPages, page } = result;
  const totalFavorites = themes.reduce((sum, theme) => sum + theme.favorites, 0);

  return (
    <div className="w-full px-6 pb-20 pt-6 sm:px-10 sm:pt-8 lg:px-16">
      {/* 刊头：压缩纵向空间，让第一张主题卡尽量出现在首屏 */}
      <section className="border-b-2 border-rule pb-6 sm:pb-8">
        <div className="flex items-start justify-between gap-6">
          <div className="max-w-3xl">
            <div className="flex items-center gap-3">
              <span className="eyebrow">Inkset Theme Gallery</span>
              <span className="h-px flex-1 bg-line" />
              <span className="hidden sm:inline eyebrow">Issue 01</span>
            </div>
            <h1 className="display mt-3 text-[clamp(1.85rem,5.5vw,3.5rem)] font-bold leading-[1.1] tracking-tight sm:mt-4">
              为公众号排版，
              <br />
              挑一个<span className="text-accent">顺眼</span>的主题。
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-ink-soft sm:mt-4">
              选一个喜欢的主题，粘贴文章，一键复制到公众号。官方与社区主题都支持实时预览，不用懂 CSS。
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2 sm:gap-x-4">
              <a
                href="#themes"
                className="inline-flex h-10 items-center gap-2 border border-rule bg-accent-strong px-4 text-xs font-medium text-background transition hover:bg-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm"
              >
                浏览主题
                <span aria-hidden className="font-mono text-xs opacity-80">
                  →
                </span>
              </a>
              <Link
                href="/import"
                className="inline-flex h-10 items-center gap-2 border border-line px-4 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm"
              >
                从我的文章提取风格
              </Link>
              <span className="hidden text-xs leading-5 text-muted md:inline">
                粘贴公众号链接，自动识别字体、配色与间距
              </span>
            </div>
            <ContinueDraftLink />
          </div>

          <dl className="hidden shrink-0 border-l border-line pl-6 text-right lg:block">
            <div>
              <dt className="eyebrow">在线主题</dt>
              <dd className="display mt-1 text-4xl font-bold leading-none">
                {total}
              </dd>
            </div>
            <div className="mt-5">
              <dt className="eyebrow">标签</dt>
              <dd className="display mt-1 text-4xl font-bold leading-none">
                {tags.length}
              </dd>
            </div>
            <div className="mt-5">
              <dt className="eyebrow">本页收藏</dt>
              <dd className="display mt-1 text-4xl font-bold leading-none">
                {totalFavorites}
              </dd>
            </div>
          </dl>
        </div>

      </section>

      {dbError ? (
        <div className="mt-6 border border-[#dcc3a0] bg-[#faf1e3] p-5 text-sm leading-7">
          <p className="font-semibold">数据库还没连上</p>
          <p className="mt-1 text-muted">先启动 Docker Desktop，然后执行：</p>
          <pre className="mt-3 overflow-x-auto bg-[#2a241d] p-4 text-xs text-[#f4eadc]">
{`docker compose up -d db
npm run db:migrate
npm run db:seed`}
          </pre>
        </div>
      ) : null}

      {/* 搜索、标签、排序共用一张筛选卡，不再分成三块横向区域 */}
      <div id="themes" className="mt-5 scroll-mt-20 border border-rule bg-card">
        <form action="/" role="search" className="flex items-center">
          <label htmlFor="theme-search" className="sr-only">
            搜索主题
          </label>
          <span className="grid h-11 w-11 shrink-0 place-items-center border-r border-line text-muted">
            <SearchIcon className="h-4 w-4" />
          </span>
          <input
            id="theme-search"
            name="q"
            defaultValue={q}
            placeholder="搜索主题名称或描述…"
            className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted/80 focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-4"
          />
          {tag ? <input type="hidden" name="tag" value={tag} /> : null}
          {sort !== "new" ? <input type="hidden" name="sort" value={sort} /> : null}
          {params.pageSize ? (
            <input type="hidden" name="pageSize" value={params.pageSize} />
          ) : null}
          <button
            type="submit"
            className="h-11 shrink-0 border-l border-rule bg-foreground px-5 text-sm font-medium text-background transition hover:bg-accent-strong"
          >
            搜索
          </button>
        </form>

        <div className="relative border-t border-line px-3 py-2">
          {/*
           * 手机端标签横向滚动，避免标签多时把主题卡推到第二屏。
           * 36px 高是有意取舍：标签数量多，44px 触控标准会横滚很久。
           */}
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible lg:pb-0">
            <span className="eyebrow mr-1 shrink-0">标签</span>
            <Link
              href={hrefWith(params, "tag", "")}
              aria-pressed={!tag}
              className={`inline-flex min-h-9 items-center whitespace-nowrap border px-3 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                tag
                  ? "border-transparent text-ink-soft hover:border-line hover:text-foreground"
                  : "border-rule bg-foreground font-medium text-background"
              }`}
            >
              全部
            </Link>
            {tags.map((item) => (
              <Link
                key={item}
                href={hrefWith(params, "tag", tag === item ? "" : item)}
                aria-pressed={tag === item}
                className={`inline-flex min-h-9 items-center whitespace-nowrap border px-3 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  tag === item
                    ? "border-rule bg-foreground font-medium text-background"
                    : "border-transparent text-ink-soft hover:border-line hover:text-foreground"
                }`}
              >
                {item}
              </Link>
            ))}
          </div>
          <span
            data-tag-fade
            aria-hidden
            className="pointer-events-none absolute inset-y-2 right-0 w-10 lg:hidden"
            style={{ background: "linear-gradient(to left, var(--card), transparent)" }}
          />
        </div>

        <div className="flex flex-col gap-2 border-t border-line px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-baseline gap-3">
            <p className="eyebrow">
              {q ? `搜索 “${q}” · ` : ""}
              共 {total} 项
              {tag ? ` · ${tag}` : ""}
            </p>
            {totalPages > 1 ? (
              <p className="eyebrow">
                {page} / {totalPages}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="eyebrow shrink-0">排序</span>
            <div
              role="group"
              aria-label="排序方式"
              className="flex shrink-0 items-center border border-line"
            >
              {SORTS.map((item, index) => (
                <Link
                  key={item.id}
                  href={hrefWith(params, "sort", item.id === "new" ? "" : item.id)}
                  aria-current={sort === item.id ? "true" : undefined}
                  className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-3 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    index > 0 ? "border-l border-line" : ""
                  } ${
                    sort === item.id
                      ? "bg-foreground font-medium text-background"
                      : "text-ink-soft hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>

      {themes.length === 0 && !dbError ? (
        <div className="mt-8 border border-dashed border-line-strong px-6 py-12 text-center">
          <p className="display text-xl font-bold">没有找到主题</p>
          <p className="mt-2 text-sm text-muted">
            换个关键词，或者清除当前筛选。
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-10 items-center border border-rule bg-foreground px-4 text-sm font-medium text-background transition hover:bg-accent-strong"
          >
            清除筛选
          </Link>
        </div>
      ) : null}

      <div className="mt-6 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {themes.map((theme, index) => (
          <ThemeCard
            key={theme.id}
            theme={theme}
            catalog={`No. ${catalogNumber((page - 1) * result.pageSize + index)}`}
          />
        ))}
      </div>

      {totalPages > 1 ? (
        <nav
          aria-label="分页"
          className="mt-14 flex items-center justify-center gap-1 text-sm"
        >
          {page > 1 ? (
            <Link
              href={buildQuery(params, { page: String(page - 1) })}
              className="inline-flex items-center gap-1 border border-line px-3.5 py-2 text-ink-soft transition hover:border-rule hover:text-foreground"
            >
              <ChevronLeftIcon className="h-4 w-4" />
              上一页
            </Link>
          ) : null}
          {pageWindow(page, totalPages).map((item) => (
            <Link
              key={item}
              href={buildQuery(params, { page: item === 1 ? "" : String(item) })}
              aria-current={item === page ? "page" : undefined}
              className={`min-w-10 border px-3 py-2 text-center font-mono text-xs transition ${
                item === page
                  ? "border-rule bg-foreground font-semibold text-background"
                  : "border-line text-ink-soft hover:border-rule hover:text-foreground"
              }`}
            >
              {String(item).padStart(2, "0")}
            </Link>
          ))}
          {page < totalPages ? (
            <Link
              href={buildQuery(params, { page: String(page + 1) })}
              className="inline-flex items-center gap-1 border border-line px-3.5 py-2 text-ink-soft transition hover:border-rule hover:text-foreground"
            >
              下一页
              <ChevronRightIcon className="h-4 w-4" />
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
