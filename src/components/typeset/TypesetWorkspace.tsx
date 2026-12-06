"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardButton } from "@/components/ClipboardButton";
import { ThemeFavoriteButton } from "@/components/ThemeFavoriteButton";
import { ThemePreview } from "@/components/ThemePreview";
import { TokenEditor } from "@/components/typeset/TokenEditor";
import { useColumnResize } from "@/components/typeset/useColumnResize";
import { ChevronLeftIcon } from "@/components/icons";
import { renderMarkdown } from "@/lib/render";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import { stableStringify } from "@/lib/stable-json";
import { countWords } from "@/lib/word-count";
import { tokensSchema, type ThemeTokens } from "@/lib/theme-schema";

/** 本地草稿按主题分键：早期是一个全站共用的 key，换主题会串味 */
const STORAGE_DRAFT_PREFIX = "inkset:draft:";
const LEGACY_STORAGE_MARKDOWN = "inkset:studio-markdown";
const STORAGE_VARIANT = "inkset:typeset-variant";

/** 停止输入多久后写库 */
const DRAFT_SAVE_DELAY = 1500;

type SaveState = "idle" | "saving" | "saved" | "error";

type BaseTheme = {
  slug: string;
  name: string;
  status: string;
  ownerName: string;
  ownerHandle: string | null;
  favorites: number;
  tokens: ThemeTokens;
};

type InitialVariant = {
  id: string;
  name: string;
  tokens: ThemeTokens;
};

const STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  pending: "待审核",
  published: "已发布",
  rejected: "已驳回",
  taken_down: "已下架",
};

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-[#f4ecdc] text-[#8a6423]",
  pending: "bg-[#e5edf9] text-[#315d9a]",
  rejected: "bg-[#f7e4e2] text-[#9a3b33]",
  taken_down: "bg-[#eee9e2] text-[#6b645c]",
};

/** localStorage 在隐私模式 / 禁用 cookie 时会直接抛错，统一包一层 */
function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 顶栏展示的保存时间，只要时分 */
function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // 写不进去不影响使用
  }
}

export function TypesetWorkspace({
  theme,
  themes,
  initialFavorited,
  initialMarkdown,
  initialDraft,
  variant,
  user,
}: {
  theme: BaseTheme;
  /** 主题切换下拉的数据源 */
  themes: { slug: string; name: string }[];
  initialFavorited: boolean;
  initialMarkdown: string;
  /** 服务端草稿；未登录或没带 ?draft= 时为 null */
  initialDraft: { id: string; markdown: string } | null;
  variant: InitialVariant | null;
  user: { id: string; name: string } | null;
}) {
  const router = useRouter();
  const [markdown, setMarkdown] = useState(initialMarkdown);

  // —— 草稿 ——
  const [draftId, setDraftId] = useState<string | null>(initialDraft?.id ?? null);
  // 已落库的内容，用来判断「有没有新改动」
  const [savedMarkdown, setSavedMarkdown] = useState(initialMarkdown);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [draftError, setDraftError] = useState("");
  const [switching, setSwitching] = useState(false);
  // 当前正在编辑的风格。保存成功后要回写 id，否则再点保存会重复建副本。
  const [activeVariant, setActiveVariant] = useState<InitialVariant | null>(variant);
  const [tokens, setTokens] = useState<ThemeTokens>(variant?.tokens ?? theme.tokens);
  const [restored, setRestored] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [nameDialogOpen, setNameDialogOpen] = useState(false);
  const [variantName, setVariantName] = useState(
    variant?.name ?? `${theme.name} · 我的版本`,
  );

  const restoredRef = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const { widths, onPointerDown, onPointerMove, onPointerUp, reset } =
    useColumnResize(gridRef);

  // 挂载后再读本地草稿，避免服务端与客户端首帧不一致
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;

    const localKey = `${STORAGE_DRAFT_PREFIX}${theme.slug}`;
    let saved = readStorage(localKey);

    // 早期版本全站共用一个 key。第一次打开时把内容采纳到当前主题，
    // 然后删掉旧 key——既不丢历史内容，也不会继续串到别的主题上。
    if (!saved) {
      const legacy = readStorage(LEGACY_STORAGE_MARKDOWN);
      if (legacy) {
        saved = legacy;
        writeStorage(localKey, legacy);
        writeStorage(LEGACY_STORAGE_MARKDOWN, null);
      }
    }

    const savedVariant = readStorage(STORAGE_VARIANT);
    if (!saved && !savedVariant) return;

    queueMicrotask(() => {
      // 服务端草稿优先级最高：已登录且带了 ?draft= 时不用本地覆盖
      if (saved && !initialDraft) {
        setMarkdown(saved);
        setSavedMarkdown(saved);
      }
      // 已经带着服务端风格进来时，本地缓存不该覆盖它
      if (savedVariant && !variant) {
        try {
          const parsed = JSON.parse(savedVariant) as {
            slug?: string;
            tokens?: ThemeTokens;
          };
          if (parsed.slug === theme.slug && parsed.tokens) setTokens(parsed.tokens);
        } catch {
          // 损坏的本地缓存直接忽略
        }
      }
      setRestored(true);
    });
  }, [theme.slug, variant, initialDraft]);

  // 本地始终留一份：游客靠它，登录用户断网时也能兜底
  useEffect(() => {
    writeStorage(`${STORAGE_DRAFT_PREFIX}${theme.slug}`, markdown);
  }, [markdown, theme.slug]);

  // 微调结果同时存本地：未登录用户下次回来还能接着调。
  // 基准是「当前风格的 tokens」而不是「原主题 tokens」——
  // 打开已保存风格时不该立刻被判成脏，也不该覆盖掉本地缓存。
  const baseTokens = activeVariant?.tokens ?? theme.tokens;
  const dirty = useMemo(
    () => stableStringify(tokens) !== stableStringify(baseTokens),
    [tokens, baseTokens],
  );

  useEffect(() => {
    if (!dirty) {
      writeStorage(STORAGE_VARIANT, null);
      return;
    }
    writeStorage(
      STORAGE_VARIANT,
      JSON.stringify({ slug: theme.slug, tokens }),
    );
  }, [dirty, tokens, theme.slug]);

  // 客户端直接渲染：renderMarkdown 是纯函数（marked + tokens，不碰 DB），
  // 没必要每次都发一轮 POST。敲字与拉色板都是 0ms 同步反馈，
  // 也不再需要「渲染中…」这类网络态。
  const rendered = useMemo(() => {
    const parsed = tokensSchema.safeParse(tokens);
    if (!parsed.success) {
      return {
        html: "",
        error: "主题 tokens 不合法，请检查当前微调值",
      };
    }
    try {
      return {
        html: renderMarkdown(markdown, parsed.data, { mode: "wechat", breaks: true }),
        error: "",
      };
    } catch (error) {
      return {
        html: "",
        error: error instanceof Error ? error.message : "渲染失败",
      };
    }
  }, [markdown, tokens]);

  const html = rendered.html;
  const words = useMemo(() => countWords(markdown), [markdown]);

  // ── 草稿自动保存 ──────────────────────────────────────
  const dirtyMarkdown = markdown !== savedMarkdown;

  const saveLabel =
    saveState === "saving"
      ? "保存中…"
      : saveState === "error"
        ? "保存失败"
        : dirtyMarkdown
          ? "未保存"
          : saveState === "saved" && savedAt
            ? `已保存 ${formatClock(savedAt)}`
            : "自动保存";

  /**
   * 把当前内容落到服务端。
   *
   * @param themeSlugForSave 这次要记录的主题——切换主题时传新主题，
   *   保证草稿在跳转后仍记得自己该用哪套 tokens 渲染。
   * @returns 草稿 id；没有可保存内容或保存失败时返回 null。
   */
  async function persistDraft(themeSlugForSave: string): Promise<string | null> {
    if (!user) return null;
    // 既没有草稿、内容也和基线一致：没必要凭空造一条
    if (!draftId && !dirtyMarkdown) return null;

    setSaveState("saving");
    setDraftError("");

    try {
      const body = JSON.stringify({ markdown, themeSlug: themeSlugForSave });

      if (!draftId) {
        const response = await fetch("/api/drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          setSaveState("error");
          setDraftError(
            typeof data.error === "string" ? data.error : "草稿保存失败",
          );
          return null;
        }

        const id = typeof data.id === "string" ? data.id : null;
        if (id) {
          setDraftId(id);
          // 地址栏跟上草稿 id，刷新后还能落回同一篇
          window.history.replaceState(
            null,
            "",
            `/typeset/${theme.slug}?draft=${id}`,
          );
        }
        setSavedMarkdown(markdown);
        setSaveState("saved");
        setSavedAt(new Date());
        return id;
      }

      const response = await fetch(`/api/drafts/${draftId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setSaveState("error");
        setDraftError(
          typeof data.error === "string" ? data.error : "草稿保存失败",
        );
        return null;
      }

      setSavedMarkdown(markdown);
      setSaveState("saved");
      setSavedAt(new Date());
      return draftId;
    } catch (error) {
      setSaveState("error");
      setDraftError(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  // 定时器回调里要拿到最新的闭包，但把 persistDraft 放进依赖会让
  // 每次输入都重置计时。用 ref 承接最新实现，effect 只依赖内容本身。
  const persistRef = useRef(persistDraft);
  useEffect(() => {
    persistRef.current = persistDraft;
  });

  useEffect(() => {
    if (!user || !dirtyMarkdown) return;

    const timer = setTimeout(() => {
      void persistRef.current(theme.slug);
    }, DRAFT_SAVE_DELAY);

    return () => clearTimeout(timer);
  }, [markdown, dirtyMarkdown, user, theme.slug, draftId]);

  // Ctrl/Cmd + S 立即保存：写作的人会本能按这个组合
  useEffect(() => {
    if (!user) return;

    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") {
        return;
      }
      // 拦住浏览器的「另存为网页」
      event.preventDefault();
      void persistRef.current(theme.slug);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user, theme.slug]);

  /** 换主题：先把内容存到新主题名下，再跳转 */
  async function switchTheme(nextSlug: string) {
    if (nextSlug === theme.slug || switching) return;
    setSwitching(true);
    const id = await persistRef.current(nextSlug);
    const query = id ? `?draft=${id}` : "";
    router.push(`/typeset/${nextSlug}${query}`);
  }


  async function save(mode: "create" | "update") {
    setSaving(true);
    setSaveError("");
    setSaveNotice("");

    try {
      const payload = { name: variantName.trim(), baseSlug: theme.slug, tokens };
      const response =
        mode === "update" && activeVariant
          ? await fetch(`/api/variants/${activeVariant.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            })
          : await fetch("/api/variants", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const details =
          data.details?.fieldErrors && typeof data.details.fieldErrors === "object"
            ? Object.values(data.details.fieldErrors as Record<string, string[]>)
                .flat()
                .join("；")
            : "";
        setSaveError(
          details || (typeof data.error === "string" ? data.error : "保存失败"),
        );
        return;
      }

      if (mode === "update" && activeVariant) {
        // 更新后本地基准同步到刚保存的 tokens，脏标记应立即归零
        setActiveVariant({ ...activeVariant, name: payload.name, tokens });
        setSaveNotice("已更新到「我的风格」");
      } else {
        const created: InitialVariant = {
          id: typeof data.id === "string" ? data.id : "",
          name: payload.name,
          tokens,
        };
        setActiveVariant(created.id ? created : null);
        // 地址栏跟上，刷新后还能落回同一个风格；不触发重新渲染
        if (created.id && typeof window !== "undefined") {
          window.history.replaceState(
            null,
            "",
            `/typeset/${theme.slug}?variant=${created.id}`,
          );
        }
        setSaveNotice("已保存到「我的风格」");
      }

      setNameDialogOpen(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  function requestSave() {
    if (!user) {
      setSaveError("保存风格需要先登录");
      return;
    }
    setSaveError("");
    setNameDialogOpen(true);
  }

  return (
    // 桌面端整页占满视口、自身不滚动，滚动交给三栏各自处理；
    // 小屏（< lg）退回整页自然滚动，否则三栏会被压进一行高度里坍塌。
    <div className="typeset-shell flex flex-col lg:h-[calc(100dvh-65px)]">
      {/* 顶栏：一条扁平的工具栏，不再占掉半屏 */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-5 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 pr-1 text-xs text-ink-soft transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" />
            返回画廊
          </Link>
          <span className="h-4 w-px shrink-0 bg-line" />
          <h1 className="display truncate text-base font-bold tracking-tight">
            {theme.name}
          </h1>
          {theme.status !== "published" ? (
            <span
              className={`hidden shrink-0 px-2 py-0.5 text-[10px] sm:inline ${
                STATUS_STYLE[theme.status] ?? "bg-[#eee9e2] text-[#6b645c]"
              }`}
            >
              {STATUS_LABEL[theme.status] ?? theme.status}
            </span>
          ) : null}
          <span className="hidden shrink-0 text-[10px] text-muted md:inline">
            {theme.ownerHandle ? (
              <Link
                href={`/u/${theme.ownerHandle}`}
                className="transition hover:text-accent"
              >
                {theme.ownerName}
              </Link>
            ) : (
              theme.ownerName
            )}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {/* 换主题：内容跟着走，只换渲染皮肤 */}
          {themes.length > 1 ? (
            <select
              value={theme.slug}
              onChange={(event) => void switchTheme(event.target.value)}
              disabled={switching}
              aria-label="切换主题"
              title="换一个主题渲染这篇内容"
              className="h-9 max-w-[9rem] shrink-0 border border-line bg-background px-2 text-xs text-ink-soft outline-none transition focus:border-accent disabled:opacity-50"
            >
              {themes.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : null}

          {theme.status === "published" ? (
            <ThemeFavoriteButton
              slug={theme.slug}
              initialCount={theme.favorites}
              initialFavorited={initialFavorited}
              variant="compact"
            />
          ) : null}

          <div className="flex items-center gap-3 font-mono text-[11px] text-muted">
            <span className="hidden sm:inline">{words} 字</span>
            {user ? (
              <span className="flex items-center gap-2">
                <span
                  title={draftError || undefined}
                  className={
                    saveState === "error"
                      ? "text-red-600"
                      : dirtyMarkdown
                        ? "text-[#8a6423]"
                        : "text-muted"
                  }
                >
                  {saveLabel}
                </span>
                <button
                  type="button"
                  onClick={() => void persistDraft(theme.slug)}
                  disabled={saveState === "saving" || !dirtyMarkdown}
                  title="保存草稿（Ctrl/Cmd + S）"
                  className="h-9 shrink-0 border border-line px-2.5 text-[11px] text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
                >
                  保存
                </button>
              </span>
            ) : (
              <Link
                href={`/login?next=/typeset/${theme.slug}`}
                className="hidden text-muted underline underline-offset-4 transition hover:text-foreground sm:inline"
              >
                登录后可跨设备保存
              </Link>
            )}
          </div>
        </div>
      </div>

      {/*
       * 三栏：各自独立滚动，分隔线可拖拽调宽。
       * 宽度用内联 grid-template-columns —— Tailwind 的任意值类
       * 表达不了运行时变量。小屏（< lg）退回单列，拖拽隐藏。
       */}
      <div
        ref={gridRef}
        className="typeset-grid grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-[minmax(0,1fr)]"
        style={
          {
            "--col-preview": `${widths.preview}px`,
            "--col-tokens": `${widths.tokens}px`,
          } as React.CSSProperties
        }
      >
        {/* 编辑区：桌面端占满整栏高度，textarea 吃掉剩余空间 */}
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2">
            <span className="eyebrow">Markdown</span>
            {restored ? (
              <span className="text-[10px] text-muted">已恢复本地草稿</span>
            ) : null}
          </div>

          <textarea
            value={markdown}
            onChange={(event) => setMarkdown(event.target.value)}
            spellCheck={false}
            aria-label="Markdown 正文"
            className="min-h-[340px] w-full flex-1 resize-none bg-card p-4 font-mono text-[13px] leading-6 outline-none transition focus:border-accent lg:min-h-0"
          />

          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
            <ClipboardButton html={html} />
            <button
              type="button"
              onClick={() => setMarkdown(SAMPLE_MARKDOWN)}
              className="inline-flex min-h-9 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              恢复示例
            </button>
            <button
              type="button"
              onClick={() => setMarkdown("")}
              className="inline-flex min-h-9 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              清空
            </button>
          </div>

          {rendered.error ? (
            <p
              role="alert"
              className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
            >
              {rendered.error}
            </p>
          ) : null}

          {draftError ? (
            <p
              role="alert"
              className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
            >
              草稿保存失败：{draftError}
              {user ? (
                <button
                  type="button"
                  onClick={() => void persistDraft(theme.slug)}
                  className="ml-2 underline underline-offset-4"
                >
                  重试
                </button>
              ) : null}
            </p>
          ) : null}
        </div>

        {/* 分隔线 1：编辑区 ↔ 预览 */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整预览栏宽度"
          onPointerDown={onPointerDown("preview")}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={reset}
          className="typeset-divider hidden cursor-col-resize touch-none items-center justify-center bg-line transition hover:bg-accent lg:flex"
        >
          <span className="h-8 w-px bg-line-strong" />
        </div>

        {/* 预览：独立滚动，改值后往上翻也能看到 */}
        <div className="flex min-h-0 flex-col border-t border-line lg:border-t-0">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2">
            <span className="eyebrow">实样预览</span>
            <span className="eyebrow">{dirty ? "已微调" : "原始"}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto bg-[#e8e3d7] p-4">
            {html ? (
              <ThemePreview html={html} />
            ) : (
              <div className="mx-auto flex h-full min-h-[360px] w-full max-w-[390px] items-center justify-center bg-white text-xs text-muted">
                {rendered.error ? "渲染失败" : "渲染中…"}
              </div>
            )}
          </div>
        </div>

        {/* 分隔线 2：预览 ↔ 微调 */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整微调栏宽度"
          onPointerDown={onPointerDown("tokens")}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={reset}
          className="typeset-divider hidden cursor-col-resize touch-none items-center justify-center bg-line transition hover:bg-accent xl:flex"
        >
          <span className="h-8 w-px bg-line-strong" />
        </div>

        {/* 微调面板：整栏独立滚动，不再被 560px 截断 */}
        <div className="flex min-h-0 min-w-0 flex-col border-t border-line lg:border-t-0">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <TokenEditor
              tokens={tokens}
              onChange={setTokens}
              onReset={() => setTokens(baseTokens)}
              dirty={dirty}
            />
          </div>

          <div className="shrink-0 border-t border-line px-3 py-2">
            {user ? (
              <button
                type="button"
                onClick={requestSave}
                disabled={saving}
                className="h-10 w-full border border-rule bg-foreground text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-60"
              >
                {activeVariant ? "保存到我的风格" : "存成我的风格"}
              </button>
            ) : (
              <Link
                href={`/login?next=/typeset/${theme.slug}`}
                className="flex h-10 w-full items-center justify-center border border-rule bg-foreground text-sm font-medium text-background transition hover:bg-accent-strong"
              >
                登录后保存风格
              </Link>
            )}
            <p className="mt-1.5 text-[10px] leading-4 text-muted">
              {user ? "保存后可继续编辑或投稿到画廊" : "未登录：结果暂存在这台设备"}
            </p>
          </div>

          {/* 保存失败只在弹窗里展示；弹窗关闭时用一个不显眼的提示兜底 */}
          {!nameDialogOpen && saveError ? (
            <p
              role="alert"
              className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {saveError}
            </p>
          ) : null}
          {saveNotice ? (
            <p
              role="status"
              className="mt-3 border border-[#bcded0] bg-[#eef6f1] px-3 py-2 text-xs text-[#23624f]"
            >
              {saveNotice}
            </p>
          ) : null}
        </div>
      </div>

      {nameDialogOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="保存风格"
          className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-5"
        >
          <div className="w-full max-w-sm border border-rule bg-card p-6 shadow-lift">
            <p className="eyebrow">保存风格</p>
            <h2 className="display mt-2 text-xl font-bold">给它起个名字</h2>
            <input
              type="text"
              value={variantName}
              onChange={(event) => setVariantName(event.target.value)}
              maxLength={60}
              className="mt-4 h-10 w-full border border-line bg-background px-3 text-sm outline-none focus:border-accent"
            />

            {/* 错误必须在弹窗内部可见——渲染在遮罩外面会被完全盖住 */}
            {saveError ? (
              <p
                role="alert"
                className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {saveError}
              </p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => save(activeVariant ? "update" : "create")}
                disabled={saving || !variantName.trim()}
                className="h-10 flex-1 border border-rule bg-foreground px-3 text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-60"
              >
                {saving
                  ? "保存中…"
                  : activeVariant
                    ? "更新当前风格"
                    : "保存"}
              </button>
              {activeVariant ? (
                <button
                  type="button"
                  onClick={() => save("create")}
                  disabled={saving || !variantName.trim()}
                  className="h-10 border border-line px-3 text-sm text-ink-soft transition hover:border-rule hover:text-foreground disabled:opacity-60"
                >
                  另存为新风格
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setNameDialogOpen(false);
                  setSaveError("");
                }}
                className="h-10 border border-line px-3 text-sm text-ink-soft transition hover:border-rule hover:text-foreground"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
