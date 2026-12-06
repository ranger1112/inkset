"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeftIcon } from "@/components/icons";
import { ThemePreview } from "@/components/ThemePreview";
import { adminFetch } from "@/lib/admin-client";
import type { ThemeInput } from "@/lib/theme-schema";

type ImportResult = {
  theme: ThemeInput;
  source: { url: string; title: string; author: string };
  note: string;
};

export default function ImportArticlePage() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [html, setHtml] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  // 挂载后再判断登录态，避免服务端与客户端首帧不一致
  const [authed, setAuthed] = useState(true);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { credentials: "same-origin" })
      .then((response) => response.json())
      .then((data: { user: { role: string } | null }) => {
        if (!cancelled) setAuthed(data.user?.role === "admin");
      })
      .catch(() => {
        if (!cancelled) setAuthed(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function analyze(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setResult(null);
    setHtml("");
    try {
      const response = await adminFetch("/api/admin/import-article", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          response.status === 401
            ? "未授权，请先到 /admin 登录"
            : response.status === 429
              ? "尝试次数过多，请稍后再试"
              : typeof data.error === "string"
                ? data.error
                : "导入失败",
        );
        return;
      }
      setResult(data as ImportResult);

      const rendered = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markdown: `# ${data.theme.name}\n\n这是从原文抽取的排版效果预览。\n\n> 引用块用来观察边框与留白。\n\n正文段落用来检查字号、行高与段间距。\n\n- 列表项一\n- 列表项二\n\n\`\`\`js\nconst x = 1;\n\`\`\`\n\n| 列一 | 列二 |\n|---|---|\n| 内容 | 内容 |`,
          tokens: data.theme.tokens,
          breaks: true,
        }),
      });
      const renderedData = await rendered.json();
      if (rendered.ok) setHtml(renderedData.html);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!result) return;
    setSaving(true);
    setError("");
    try {
      const response = await adminFetch("/api/admin/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...result.theme, status: "draft" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          typeof data.error === "string" ? data.error : "保存失败，可能是 slug 被占用",
        );
        return;
      }
      setNotice(`已保存为草稿：${data.theme.name}，去管理后台继续编辑。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="w-full px-6 pb-20 pt-8 sm:px-10 lg:px-16">
      <div className="flex items-center justify-between border-b border-line pb-4">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center gap-1.5 pr-2 text-xs text-ink-soft transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ChevronLeftIcon className="h-3.5 w-3.5" />
          返回管理
        </Link>
        <span className="eyebrow">导入 · 文章风格抽取</span>
      </div>

      <header className="mt-8 border-b-2 border-rule pb-6">
        <h1 className="display text-[clamp(1.8rem,5vw,2.3rem)] font-bold leading-[1.15] tracking-tight">
          从文章里，把风格<span className="text-accent">捞出来</span>。
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-ink-soft">
          粘贴一篇公众号文章链接，解析正文的内联样式，归纳成一套可编辑的主题 tokens。结果会先保存为草稿，不会直接发布。
        </p>
      </header>

      {!authed ? (
        <div className="mt-6 border border-[#dcc3a0] bg-[#faf1e3] p-5 text-sm">
          请先到{" "}
          <Link
            href="/admin"
            className="inline-flex min-h-11 items-center text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            管理后台
          </Link>{" "}
          登录管理员账号。
        </div>
      ) : null}

      <form onSubmit={analyze} className="mt-8 flex max-w-2xl items-stretch border border-rule">
        <input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://mp.weixin.qq.com/s/..."
          className="h-12 min-w-0 flex-1 bg-card px-4 text-sm outline-none placeholder:text-muted/80"
        />
        <button
          type="submit"
          disabled={busy || !url.trim() || !authed}
          className="h-12 shrink-0 border-l border-rule bg-foreground px-6 text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-50"
        >
          {busy ? "解析中…" : "解析风格"}
        </button>
      </form>

      {error ? (
        <p
          role="alert"
          className="mt-4 max-w-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mt-4 max-w-2xl border border-[#bcded0] bg-[#eef6f1] px-4 py-3 text-sm text-[#23624f]"
        >
          {notice}
        </p>
      ) : null}

      {result ? (
        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div>
            <div className="border-b border-rule pb-2">
              <span className="eyebrow">解析结果</span>
            </div>
            <dl className="mt-4 divide-y divide-line border-y border-line">
              <Row label="原文标题" value={result.source.title || "（未识别）"} />
              <Row label="作者" value={result.source.author || "（未识别）"} />
              <Row label="主题名" value={result.theme.name} />
              <Row label="slug" value={result.theme.slug} mono />
              <Row label="分类" value={result.theme.category ?? "other"} />
            </dl>

            <div className="mt-6">
              <p className="eyebrow">配色采样</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  result.theme.tokens.page.background,
                  result.theme.tokens.page.color,
                  result.theme.tokens.link.color,
                  result.theme.tokens.inlineCode.color,
                  result.theme.tokens.codeBlock.background,
                  result.theme.tokens.blockquote.borderLeft?.split(" ").pop(),
                ]
                  .filter((color): color is string => Boolean(color))
                  .map((color, index) => (
                    <span
                      key={`${color}-${index}`}
                      className="inline-flex items-center gap-2 border border-line px-2 py-1"
                    >
                      <span
                        className="h-4 w-4 border border-black/10"
                        style={{ background: color }}
                      />
                      <span className="font-mono text-[11px] text-ink-soft">
                        {color}
                      </span>
                    </span>
                  ))}
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={saveDraft}
                disabled={saving}
                className="border border-rule bg-foreground px-5 py-2.5 text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-50"
              >
                {saving ? "保存中…" : "保存为草稿"}
              </button>
              <p className="text-xs text-muted">{result.note}</p>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between border-b border-rule pb-2">
              <span className="eyebrow">抽出样式预览</span>
              <span className="eyebrow">390px</span>
            </div>
            <div className="mt-4 bg-[#e8e3d7] p-5">
              {html ? (
                <ThemePreview html={html} />
              ) : (
                <div className="mx-auto flex h-[360px] w-full max-w-[390px] items-center justify-center bg-white text-xs text-muted">
                  渲染中…
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="eyebrow">{label}</dt>
      <dd className={`max-w-[70%] truncate text-sm ${mono ? "font-mono text-xs" : ""}`}>
        {value}
      </dd>
    </div>
  );
}
