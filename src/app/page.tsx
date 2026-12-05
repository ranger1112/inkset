import Link from "next/link";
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
  { id: "downloads", label: "最多下载" },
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
  // 换筛选条件时回到第一页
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
  const totalDownloads = themes.reduce((sum, theme) => sum + theme.downloads, 0);

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-10">
      <section className="relative overflow-hidden rounded-frame border border-line bg-card px-6 py-10 shadow-soft sm:px-10 sm:py-12">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-accent-soft blur-2xl"
        />
        <div className="relative flex flex-col gap-10 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-medium uppercase tracking-[0.3em] text-accent">
              WeChat Theme Gallery
            </p>
            <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
              为公众号排版，
              <br className="hidden sm:block" />
              挑一个顺眼的主题。
            </h1>
            <p className="mt-4 text-sm leading-7 text-ink-soft">
              官方主题 + 社区创作。所有主题都是受限的 JSON 设计令牌——安全、可预览、可导出。
            </p>

            <form
              action="/"
              role="search"
              className="mt-7 flex max-w-xl items-center gap-2 rounded-2xl border border-line bg-background p-1.5 shadow-soft transition focus-within:border-accent"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center text-muted">
                <SearchIcon className="h-4 w-4" />
              </span>
              <input
                name="q"
                defaultValue={q}
                placeholder="搜索主题名称或描述…"
                className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/80"
              />
              {tag ? <input type="hidden" name="tag" value={tag} /> : null}
              {sort !== "new" ? <input type="hidden" name="sort" value={sort} /> : null}
              {params.pageSize ? (
                <input type="hidden" name="pageSize" value={params.pageSize} />
              ) : null}
              <button
                type="submit"
                className="h-10 shrink-0 rounded-xl bg-accent px-5 text-sm font-medium text-white transition hover:bg-accent-strong"
              >
                搜索
              </button>
            </form>
          </div>

          <aside className="grid w-full max-w-md grid-cols-2 gap-3 lg:w-auto lg:shrink-0">
            <Stat label="在线主题" value={total} suffix="套" />
            <Stat label="主题标签" value={tags.length} suffix="个" />
            <Stat label="本页下载" value={totalDownloads} suffix="次" />
            <Stat label="JSON 协议" value="1" suffix="版" mono />
          </aside>
        </div>
      </section>

      {dbError ? (
        <div className="mt-6 rounded-2xl border border-[#e7c9a8] bg-[#fff6ea] p-5 text-sm leading-7">
          <p className="font-semibold">数据库还没连上</p>
          <p className="mt-1 text-muted">先启动 Docker Desktop，然后执行：</p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-[#2a241d] p-4 text-xs text-[#f4eadc]">
{`docker compose up -d db
npm run db:migrate
npm run db:seed`}
          </pre>
        </div>
      ) : null}

      <div className="mt-10 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip href={hrefWith(params, "tag", "")} active={!tag}>
            全部
          </FilterChip>
          {tags.map((item) => (
            <FilterChip
              key={item}
              href={hrefWith(params, "tag", tag === item ? "" : item)}
              active={tag === item}
            >
              {item}
            </FilterChip>
          ))}
        </div>

        <div
          role="group"
          aria-label="排序方式"
          className="flex w-full items-center gap-1 rounded-full border border-line bg-card p-1 text-xs shadow-soft sm:w-fit"
        >
          {SORTS.map((item) => (
            <Link
              key={item.id}
              href={hrefWith(params, "sort", item.id === "new" ? "" : item.id)}
              aria-current={sort === item.id ? "true" : undefined}
              className={`flex-1 rounded-full px-3.5 py-1.5 text-center transition sm:flex-none ${
                sort === item.id
                  ? "bg-[#23201c] font-medium text-[#fbf7ef]"
                  : "text-ink-soft hover:text-foreground"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-5 flex items-baseline justify-between gap-4 border-b border-line/80 pb-3">
        <p className="text-sm text-ink-soft">
          {q ? (
            <>
              搜索 <span className="font-medium text-foreground">“{q}”</span>
              {" · "}
            </>
          ) : null}
          共 <span className="font-semibold text-foreground">{total}</span> 个主题
          {tag ? (
            <>
              {" · "}标签{" "}
              <span className="font-medium text-accent-strong">{tag}</span>
            </>
          ) : null}
        </p>
        {totalPages > 1 ? (
          <p className="shrink-0 text-xs text-muted">
            第 {page} / {totalPages} 页
          </p>
        ) : null}
      </div>

      {themes.length === 0 && !dbError ? (
        <div className="mt-10 rounded-frame border border-dashed border-line-strong bg-card px-6 py-16 text-center">
          <p className="text-lg font-semibold">没有找到主题</p>
          <p className="mt-2 text-sm text-muted">
            换个关键词，或者去{" "}
            <Link href="/admin" className="text-accent underline underline-offset-4">
              管理后台
            </Link>{" "}
            新建一个。
          </p>
        </div>
      ) : null}

      <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {themes.map((theme) => (
          <ThemeCard key={theme.id} theme={theme} />
        ))}
      </div>

      {totalPages > 1 ? (
        <nav
          aria-label="分页"
          className="mt-12 flex flex-wrap items-center justify-center gap-2 text-sm"
        >
          {page > 1 ? (
            <Link
              href={buildQuery(params, { page: String(page - 1) })}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-card px-3.5 py-2 text-ink-soft shadow-soft transition hover:border-accent hover:text-accent"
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
              className={`min-w-10 rounded-xl border px-3 py-2 text-center transition ${
                item === page
                  ? "border-accent bg-accent font-semibold text-white shadow-soft"
                  : "border-line bg-card text-ink-soft shadow-soft hover:border-accent hover:text-accent"
              }`}
            >
              {item}
            </Link>
          ))}
          {page < totalPages ? (
            <Link
              href={buildQuery(params, { page: String(page + 1) })}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-card px-3.5 py-2 text-ink-soft shadow-soft transition hover:border-accent hover:text-accent"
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

function Stat({
  label,
  value,
  suffix,
  mono = false,
}: {
  label: string;
  value: number | string;
  suffix: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-line/80 bg-background/70 px-4 py-3.5">
      <p className="text-[11px] tracking-wide text-muted">{label}</p>
      <p
        className={`mt-1 text-2xl font-semibold leading-none ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
        <span className="ml-1 text-xs font-normal text-muted">{suffix}</span>
      </p>
    </div>
  );
}

function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-pressed={active}
      className={`rounded-full border px-3.5 py-1.5 text-xs transition ${
        active
          ? "border-accent bg-accent font-medium text-white shadow-soft"
          : "border-line bg-card text-ink-soft hover:border-accent hover:text-accent"
      }`}
    >
      {children}
    </Link>
  );
}
