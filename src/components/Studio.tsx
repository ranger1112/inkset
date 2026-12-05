"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardButton } from "@/components/ClipboardButton";
import { ThemePreview } from "@/components/ThemePreview";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import type { ThemeTokens } from "@/lib/theme-schema";

type ThemeOption = {
  slug: string;
  name: string;
  category: string | null;
  tokens: ThemeTokens;
};

const STORAGE_KEY = "themedock:studio-markdown";
const STORAGE_THEME = "themedock:studio-theme";

export function Studio({ themes }: { themes: ThemeOption[] }) {
  const [markdown, setMarkdown] = useState(SAMPLE_MARKDOWN);
  const [themeSlug, setThemeSlug] = useState(themes[0]?.slug ?? "");
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [rendering, setRendering] = useState(false);
  const [countChars, setCountChars] = useState(true);
  const [restored, setRestored] = useState(false);
  const firstRender = useRef(true);

  const activeTheme = useMemo(
    () => themes.find((theme) => theme.slug === themeSlug) ?? themes[0],
    [themes, themeSlug],
  );

  // 挂载后再读本地草稿：服务端与客户端首帧一致，避免 hydration 不匹配。
  // 只恢复一次，后续编辑由用户操作驱动。
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const savedMarkdown = window.localStorage.getItem(STORAGE_KEY);
    const savedTheme = window.localStorage.getItem(STORAGE_THEME);
    if (!savedMarkdown && !savedTheme) return;
    // 微任务里恢复，避免与首帧渲染同步竞争
    queueMicrotask(() => {
      if (savedMarkdown) setMarkdown(savedMarkdown);
      if (savedTheme && themes.some((theme) => theme.slug === savedTheme)) {
        setThemeSlug(savedTheme);
      }
      setRestored(true);
    });
  }, [themes]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, markdown);
  }, [markdown]);

  useEffect(() => {
    if (themeSlug) window.localStorage.setItem(STORAGE_THEME, themeSlug);
  }, [themeSlug]);

  useEffect(() => {
    if (!activeTheme) return;
    let cancelled = false;
    // 防抖后的异步渲染：setState 只发生在回调里，不在 effect 同步执行
    const timer = setTimeout(async () => {
      if (cancelled) return;
      setRendering(true);
      try {
        const response = await fetch("/api/render", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            markdown,
            tokens: activeTheme.tokens,
            breaks: true,
          }),
        });
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setError(typeof data.error === "string" ? data.error : "渲染失败");
          return;
        }
        setError("");
        setHtml(data.html);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
          firstRender.current = false;
        }
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [markdown, activeTheme]);

  const words = useMemo(() => {
    const plain = markdown
      .replace(/```[\s\S]*?```/g, "")
      .replace(/[#>*_`~\-|]/g, " ")
      .trim();
    return plain ? plain.split(/\s+/).length : 0;
  }, [markdown]);

  const sizeKb = useMemo(
    () => Math.max(1, Math.round(new Blob([html]).size / 1024)),
    [html],
  );

  if (!activeTheme) {
    return (
      <div className="border border-dashed border-line-strong px-6 py-16 text-center">
        <p className="display text-xl font-bold">还没有可用主题</p>
        <p className="mt-2 text-sm text-muted">
          先去管理后台发布一套主题，再回来排版。
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex items-center gap-3">
            <label htmlFor="studio-theme" className="eyebrow">
              主题
            </label>
            <select
              id="studio-theme"
              value={themeSlug}
              onChange={(event) => setThemeSlug(event.target.value)}
              className="h-9 border border-line bg-card px-3 text-sm outline-none transition focus:border-accent"
            >
              {themes.map((theme) => (
                <option key={theme.slug} value={theme.slug}>
                  {theme.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-muted">
            <span className="font-mono">{words} 字</span>
            <span className="font-mono">{sizeKb} KB</span>
            <span className={`font-mono ${rendering ? "text-accent" : ""}`}>
              {rendering ? "渲染中…" : "已同步"}
            </span>
          </div>
        </div>

        {restored ? (
          <p className="mt-3 text-xs text-muted">
            已恢复上次的本地草稿（只存在这台设备）。
          </p>
        ) : null}

        <label htmlFor="studio-markdown" className="eyebrow mt-5 block">
          Markdown 正文
        </label>
        <textarea
          id="studio-markdown"
          value={markdown}
          onChange={(event) => setMarkdown(event.target.value)}
          spellCheck={false}
          className="mt-2 h-[420px] w-full resize-y border border-line bg-card p-4 font-mono text-[13px] leading-6 outline-none transition focus:border-accent"
        />

        {error ? (
          <p
            role="alert"
            className="mt-3 border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <ClipboardButton html={html} disabled={rendering} />
          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={countChars}
              onChange={(event) => setCountChars(event.target.checked)}
              className="accent-accent"
            />
            显示字数
          </label>
          <button
            type="button"
            onClick={() => setMarkdown(SAMPLE_MARKDOWN)}
            className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            恢复示例
          </button>
          <button
            type="button"
            onClick={() => setMarkdown("")}
            className="inline-flex min-h-11 items-center border border-line px-3 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            清空
          </button>
        </div>

        <p className="mt-4 border-t border-line pt-3 text-xs leading-6 text-muted">
          复制后到公众号后台编辑器里直接粘贴，内联样式会一起带过去。图片需要先在微信里上传，本工具不改动图片地址。
        </p>
      </div>

      <div className="order-first lg:order-last">
        <div className="flex items-center justify-between border-b border-rule pb-2">
          <span className="eyebrow">实样预览</span>
          <span className="eyebrow">{activeTheme.name}</span>
        </div>
        <div className="mt-4 bg-[#e8e3d7] p-5">
          {html ? (
            <ThemePreview html={html} />
          ) : (
            <div className="mx-auto flex h-[480px] w-full max-w-[390px] items-center justify-center bg-white text-xs text-muted">
              {error ? "渲染失败" : "渲染中…"}
            </div>
          )}
        </div>
        {countChars ? (
          <p className="mt-3 text-center text-[11px] text-muted">
            预估阅读时长约 {Math.max(1, Math.ceil(words / 400))} 分钟
          </p>
        ) : null}
      </div>
    </div>
  );
}
