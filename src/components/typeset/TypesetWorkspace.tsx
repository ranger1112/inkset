"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardButton } from "@/components/ClipboardButton";
import { ThemePreview } from "@/components/ThemePreview";
import { TokenEditor } from "@/components/typeset/TokenEditor";
import { useColumnResize } from "@/components/typeset/useColumnResize";
import { ChevronLeftIcon } from "@/components/icons";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import type { ThemeTokens } from "@/lib/theme-schema";

const STORAGE_MARKDOWN = "inkset:studio-markdown";
const STORAGE_VARIANT = "inkset:typeset-variant";

type BaseTheme = {
  slug: string;
  name: string;
  tokens: ThemeTokens;
};

type InitialVariant = {
  id: string;
  name: string;
  tokens: ThemeTokens;
};

export function TypesetWorkspace({
  theme,
  initialMarkdown,
  variant,
  user,
}: {
  theme: BaseTheme;
  initialMarkdown: string;
  variant: InitialVariant | null;
  user: { id: string; name: string } | null;
}) {
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [tokens, setTokens] = useState<ThemeTokens>(variant?.tokens ?? theme.tokens);
  const [html, setHtml] = useState("");
  const [renderError, setRenderError] = useState("");
  const [rendering, setRendering] = useState(false);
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

    const saved = window.localStorage.getItem(STORAGE_MARKDOWN);
    const savedVariant = window.localStorage.getItem(STORAGE_VARIANT);
    if (!saved && !savedVariant) return;

    queueMicrotask(() => {
      if (saved) setMarkdown(saved);
      if (savedVariant && !variant) {
        try {
          const parsed = JSON.parse(savedVariant) as { slug?: string; tokens?: ThemeTokens };
          if (parsed.slug === theme.slug && parsed.tokens) setTokens(parsed.tokens);
        } catch {
          // 损坏的本地缓存直接忽略
        }
      }
      setRestored(true);
    });
  }, [theme.slug, variant]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_MARKDOWN, markdown);
  }, [markdown]);

  // 微调结果同时存本地：未登录用户下次回来还能接着调
  useEffect(() => {
    if (tokens === theme.tokens) {
      window.localStorage.removeItem(STORAGE_VARIANT);
      return;
    }
    window.localStorage.setItem(
      STORAGE_VARIANT,
      JSON.stringify({ slug: theme.slug, tokens }),
    );
  }, [tokens, theme.tokens, theme.slug]);

  // 防抖渲染
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      setRendering(true);
      try {
        const response = await fetch("/api/render", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markdown, tokens, breaks: true }),
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;

        if (!response.ok) {
          setRenderError(
            typeof data.error === "string" ? data.error : "渲染失败",
          );
          return;
        }
        setRenderError("");
        setHtml(data.html);
      } catch (error) {
        if (!cancelled) {
          setRenderError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [markdown, tokens]);

  const words = useMemo(() => {
    const plain = markdown
      .replace(/```[\s\S]*?```/g, "")
      .replace(/[#>*_`~\-|]/g, " ")
      .trim();
    return plain ? plain.split(/\s+/).length : 0;
  }, [markdown]);

  const dirty = tokens !== theme.tokens;

  async function save(mode: "create" | "update") {
    setSaving(true);
    setSaveError("");
    setSaveNotice("");

    try {
      const payload = { name: variantName.trim(), baseSlug: theme.slug, tokens };
      const response =
        mode === "update" && variant
          ? await fetch(`/api/variants/${variant.id}`, {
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

      setSaveNotice(
        mode === "update" ? "已更新到「我的风格」" : "已保存到「我的风格」",
      );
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
    // 整页占满视口、自身不滚动；滚动交给三栏各自处理。
    // 用 flex-1 + min-h-0 让外壳吃掉 <main> 的剩余高度，
    // 不写死 100dvh——否则会漏算根布局的 header 和 footer。
    // 显式算高度：视口 − 根布局 header(64px) − footer(约 166px)。
    // 不用 flex 链是因为 main 没有确定高度，min-h-0 只会让内容撑开。
    // 排版页是工作台场景，不需要页脚，因此这里把它挤出视口。
    <div className="typeset-shell flex h-[calc(100dvh-4rem)] flex-col">
      {/* 顶栏：一条扁平的工具栏，不再占掉半屏 */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-5 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={`/themes/${theme.slug}`}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 pr-1 text-xs text-ink-soft transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" />
            返回主题
          </Link>
          <span className="h-4 w-px shrink-0 bg-line" />
          <h1 className="display truncate text-base font-bold tracking-tight">
            {theme.name}
          </h1>
          <span className="eyebrow hidden shrink-0 sm:inline">排版</span>
        </div>

        <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-muted">
          <span className="hidden sm:inline">{words} 字</span>
          <span className={rendering ? "text-accent" : ""}>
            {rendering ? "渲染中…" : "已同步"}
          </span>
        </div>
      </div>

      {/*
       * 三栏：各自独立滚动，分隔线可拖拽调宽。
       * 宽度用内联 grid-template-columns —— Tailwind 的任意值类
       * 表达不了运行时变量。小屏（< lg）退回单列，拖拽隐藏。
       */}
      <div
        ref={gridRef}
        className="typeset-grid grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)]"
        style={
          {
            "--col-preview": `${widths.preview}px`,
            "--col-tokens": `${widths.tokens}px`,
          } as React.CSSProperties
        }
      >
        {/* 编辑区：占满整栏高度，textarea 吃掉剩余空间 */}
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
            className="min-h-0 w-full flex-1 resize-none bg-card p-4 font-mono text-[13px] leading-6 outline-none transition focus:border-accent"
          />

          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
            <ClipboardButton html={html} disabled={rendering} />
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

          {renderError ? (
            <p
              role="alert"
              className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
            >
              {renderError}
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
        <div className="flex min-h-0 flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2">
            <span className="eyebrow">实样预览</span>
            <span className="eyebrow">{dirty ? "已微调" : "原始"}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto bg-[#e8e3d7] p-4">
            {html ? (
              <ThemePreview html={html} />
            ) : (
              <div className="mx-auto flex h-full min-h-[320px] w-full max-w-[390px] items-center justify-center bg-white text-xs text-muted">
                {renderError ? "渲染失败" : "渲染中…"}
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
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <TokenEditor
              tokens={tokens}
              onChange={setTokens}
              onReset={() => setTokens(theme.tokens)}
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
                {variant ? "保存到我的风格" : "存成我的风格"}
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

          {saveError ? (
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
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => save(variant ? "update" : "create")}
                disabled={saving || !variantName.trim()}
                className="h-10 flex-1 border border-rule bg-foreground text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-60"
              >
                {saving ? "保存中…" : "保存"}
              </button>
              <button
                type="button"
                onClick={() => setNameDialogOpen(false)}
                className="h-10 border border-line px-4 text-sm text-ink-soft transition hover:border-rule hover:text-foreground"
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
