import Link from "next/link";
import { ThemeCard } from "@/components/ThemeCard";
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

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      <section className="rounded-3xl border border-line bg-card px-6 py-10 shadow-sm sm:px-10">
        <div className="max-w-2xl">
          <p className="text-xs uppercase tracking-[0.25em] text-muted">
            WeChat Theme Gallery
          </p>
          <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
            为公众号排版，
            <br className="hidden sm:block" />
            挑一个顺眼的主题。
          </h1>
          <p className="mt-4 text-sm leading-7 text-muted">
            官方主题 + 社区创作。所有主题都是受限的 JSON 设计令牌，安全、可预览、可导出。
          </p>
        </div>

        <form action="/" className="mt-7 flex max-w-xl gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="搜索主题名称或描述…"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-background px-4 text-sm outline-none transition focus:border-accent"
          />
          {tag ? <input type="hidden" name="tag" value={tag} /> : null}
          {sort !== "new" ? <input type="hidden" name="sort" value={sort} /> : null}
          {params.pageSize ? (
            <input type="hidden" name="pageSize" value={params.pageSize} />
          ) : null}
          <button
            type="submit"
            className="h-11 rounded-xl bg-accent px-5 text-sm font-medium text-white transition hover:bg-[#28605a]"
          >
            搜索
          </button>
        </form>
      </section>

      {dbError ? (
        <div className="mt-6 rounded-2xl border border-[#e7c9a8] bg-[#fff6ea] p-5 text-sm leading-7">
          <p className="font-semibold">数据库还没连上</p>
          <p className="mt-1 text-muted">
            先启动 Docker Desktop，然后执行：
          </p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-[#2a241d] p-4 text-xs text-[#f4eadc]">
{`docker compose up -d db
npm run db:migrate
npm run db:seed`}
          </pre>
        </div>
      ) : null}

      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={hrefWith(params, "tag", "")}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${
              tag
                ? "border-line text-muted hover:border-accent hover:text-accent"
                : "border-accent bg-accent text-white"
            }`}
          >
            全部
          </Link>
          {tags.map((item) => (
            <Link
              key={item}
              href={hrefWith(params, "tag", tag === item ? "" : item)}
              className={`rounded-full border px-3 py-1.5 text-xs transition ${
                tag === item
                  ? "border-accent bg-accent text-white"
                  : "border-line text-muted hover:border-accent hover:text-accent"
              }`}
            >
              {item}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-1 text-xs text-muted">
          {SORTS.map((item) => (
            <Link
              key={item.id}
              href={hrefWith(params, "sort", item.id === "new" ? "" : item.id)}
              className={`rounded-full px-3 py-1.5 transition ${
                sort === item.id
                  ? "bg-[#e8e3da] text-foreground"
                  : "hover:text-accent"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs text-muted">
        {q ? `“${q}” · ` : ""}
        共 {total} 个主题{totalPages > 1 ? ` · 第 ${page} / ${totalPages} 页` : ""}
      </p>

      {themes.length === 0 && !dbError ? (
        <div className="mt-10 rounded-2xl border border-dashed border-line bg-card p-12 text-center">
          <p className="text-lg font-semibold">没有找到主题</p>
          <p className="mt-2 text-sm text-muted">
            换个关键词，或者去{" "}
            <Link href="/admin" className="text-accent underline">
              管理后台
            </Link>{" "}
            新建一个。
          </p>
        </div>
      ) : null}

      <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {themes.map((theme) => (
          <ThemeCard key={theme.id} theme={theme} />
        ))}
      </div>

      {totalPages > 1 ? (
        <nav
          aria-label="分页"
          className="mt-10 flex flex-wrap items-center justify-center gap-2 text-sm"
        >
          {page > 1 ? (
            <Link
              href={buildQuery(params, { page: String(page - 1) })}
              className="rounded-lg border border-line px-3 py-1.5 text-muted transition hover:border-accent hover:text-accent"
            >
              上一页
            </Link>
          ) : null}
          {pageWindow(page, totalPages).map((item) => (
            <Link
              key={item}
              href={buildQuery(params, { page: item === 1 ? "" : String(item) })}
              aria-current={item === page ? "page" : undefined}
              className={`rounded-lg border px-3 py-1.5 transition ${
                item === page
                  ? "border-accent bg-accent text-white"
                  : "border-line text-muted hover:border-accent hover:text-accent"
              }`}
            >
              {item}
            </Link>
          ))}
          {page < totalPages ? (
            <Link
              href={buildQuery(params, { page: String(page + 1) })}
              className="rounded-lg border border-line px-3 py-1.5 text-muted transition hover:border-accent hover:text-accent"
            >
              下一页
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
