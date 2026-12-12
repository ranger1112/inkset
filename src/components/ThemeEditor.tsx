"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { CheckIcon, ChevronLeftIcon } from "@/components/icons";
import { RegionSpacingEditor } from "@/components/RegionSpacingEditor";
import { adminFetch } from "@/lib/admin-client";
import { renderMarkdown } from "@/lib/render";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import { seedThemes } from "@/lib/themes";
import {
  CATEGORIES,
  FONT_STACKS,
  LICENSES,
  formatZodError,
  isThemeColor,
  tokensSchema,
  type ThemeTokens,
} from "@/lib/theme-schema";
import { ThemePreview } from "./ThemePreview";

type Mode = "create" | "edit";
type Meta = {
  name: string;
  slug: string;
  description: string;
  tags: string;
  license: string;
  version: string;
  category: string;
  price: string;
  currency: string;
};
type ThemeRecord = {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: string;
  license: string;
  version: string;
  category: string | null;
  tags: string[];
  price?: number;
  currency?: string;
  tokens: ThemeTokens;
};

const INITIAL_META: Meta = {
  name: "我的主题",
  slug: "my-theme",
  description: "一句话描述这个主题的配色和适用场景。",
  tags: "极简, 长文",
  license: "MIT",
  version: "1.0.0",
  category: "minimal",
  price: "0",
  currency: "CNY",
};

const CATEGORY_LABELS: Record<string, string> = {
  minimal: "极简",
  tech: "技术",
  magazine: "杂志",
  warm: "暖色",
  dark: "暗色",
  other: "其他",
};

const FONT_OPTIONS = [
  { value: FONT_STACKS[0], label: "系统无衬线" },
  { value: FONT_STACKS[2], label: "衬线" },
  { value: FONT_STACKS[3], label: "system-ui" },
];

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function getToken(tokens: ThemeTokens, path: string[], fallback = ""): string {
  let current: unknown = tokens;
  for (const key of path) {
    if (!current || typeof current !== "object") return fallback;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" ? current : fallback;
}

function setToken(tokens: ThemeTokens, path: string[], value: string): ThemeTokens {
  const next = clone(tokens) as Record<string, Record<string, unknown>>;
  let current: Record<string, unknown> = next;
  for (let index = 0; index < path.length - 1; index += 1) {
    const key = path[index];
    if (!current[key] || typeof current[key] !== "object") current[key] = {};
    current = current[key] as Record<string, unknown>;
  }
  current[path[path.length - 1]] = value;
  return next as unknown as ThemeTokens;
}

/**
 * 主题编辑器。
 *
 * `scope` 决定读写走哪套接口：
 * - admin：`/api/admin/themes*`，可以做版本检查、下架、JSON 校验
 * - creator：`/api/workspace/themes*`，只能改自己的草稿 / 被驳回主题，
 *   保存后可以一键提交审核
 */
export function ThemeEditor({
  mode,
  themeId,
  scope = "admin",
}: {
  mode: Mode;
  themeId?: string;
  scope?: "admin" | "creator";
}) {
  const router = useRouter();
  const isCreator = scope === "creator";
  const basePath = isCreator ? "/api/workspace/themes" : "/api/admin/themes";
  const [meta, setMeta] = useState<Meta>(INITIAL_META);
  // 与排版页一致：保留最后一份合法 tokens，非法输入时预览不消失。
  const [tokenState, setTokenState] = useState(() => {
    const initial = clone(seedThemes[0].tokens);
    return { tokens: initial, previewTokens: initial };
  });
  const tokens = tokenState.tokens;
  const previewTokens = tokenState.previewTokens;
  function setTokens(next: ThemeTokens) {
    setTokenState((previous) =>
      tokensSchema.safeParse(next).success
        ? { tokens: next, previewTokens: next }
        : { ...previous, tokens: next },
    );
  }
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [markdown, setMarkdown] = useState(SAMPLE_MARKDOWN);
  const [jsonText, setJsonText] = useState("");
  const [showJson, setShowJson] = useState(false);
  const [loading, setLoading] = useState(mode === "edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const payload = useMemo(() => {
    const tags = meta.tags
      .split(/[,，\s]+/)
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 5);
    // 价格以「分」为单位存储；输入非法时回落 0，避免把 NaN 发给服务端
    const parsedPrice = Number.parseInt(meta.price.trim(), 10);
    return {
      schemaVersion: 1,
      slug: meta.slug.trim(),
      name: meta.name.trim(),
      description: meta.description.trim(),
      platform: "wechat",
      category: meta.category || undefined,
      tags,
      license: meta.license,
      version: meta.version.trim(),
      price: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
      currency: meta.currency === "USD" ? "USD" : "CNY",
      tokens,
    };
  }, [meta, tokens]);

  useEffect(() => {
    if (mode !== "edit" || !themeId) return;

    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${basePath}/${themeId}`, {
          credentials: "same-origin",
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "加载失败");
        if (cancelled) return;
        const theme = data.theme as ThemeRecord;
        setMeta({
          name: theme.name,
          slug: theme.slug,
          description: theme.description,
          tags: theme.tags.join(", "),
          license: theme.license,
          version: theme.version,
          category: theme.category ?? "other",
          price: String(theme.price ?? 0),
          currency: theme.currency ?? "CNY",
        });
        setTokens(theme.tokens);
        setStatus(theme.status === "published" ? "published" : "draft");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode, themeId, basePath]);

  const parsedTokens = useMemo(() => tokensSchema.safeParse(tokens), [tokens]);
  const previewParsed = useMemo(
    () => tokensSchema.safeParse(previewTokens),
    [previewTokens],
  );

  // 与排版页一致：渲染是纯函数，直接在客户端算，不走网络。
  // 非法值用最后一份合法 tokens 渲染，避免预览整块消失。
  const rendered = useMemo(() => {
    if (loading) return { html: "", error: "" };
    const source = parsedTokens.success
      ? parsedTokens.data
      : previewParsed.success
        ? previewParsed.data
        : null;
    const styleError = parsedTokens.success
      ? ""
      : JSON.stringify(formatZodError(parsedTokens.error), null, 2);
    if (!source) return { html: "", error: styleError };
    try {
      return {
        html: renderMarkdown(markdown, source, { mode: "wechat", breaks: true }),
        error: styleError,
      };
    } catch (err) {
      return {
        html: "",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [markdown, parsedTokens, previewParsed, loading]);

  function updateMeta(key: keyof Meta, value: string) {
    setMeta((previous) => ({ ...previous, [key]: value }));
  }

  function updateToken(path: string[], value: string) {
    setTokens(setToken(tokens, path, value));
  }

  const headingStyle =
    getToken(tokens, ["headings", "h2", "borderLeft"], "none") !== "none"
      ? "left"
      : getToken(tokens, ["headings", "h2", "borderBottom"], "none") !== "none"
        ? "underline"
        : "none";

  function applyHeadingStyle(style: string) {
    const next = clone(tokens);
    const accent = getToken(tokens, ["link", "color"], "#2f6f68");
    const line = getToken(tokens, ["table", "borderColor"], "#e6e1d8");
    if (style === "left") {
      next.headings.h2.borderLeft = `3px solid ${accent}`;
      next.headings.h2.paddingLeft = "12px";
      next.headings.h2.borderBottom = "none";
    } else if (style === "underline") {
      next.headings.h2.borderLeft = "none";
      next.headings.h2.paddingLeft = "0";
      next.headings.h2.borderBottom = `1px solid ${line}`;
    } else {
      next.headings.h2.borderLeft = "none";
      next.headings.h2.paddingLeft = "0";
      next.headings.h2.borderBottom = "none";
    }
    setTokens(next);
  }

  function makeSlug() {
    const slug = meta.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (slug) updateMeta("slug", slug);
    else setNotice("中文名称生成不了英文 slug，请手动填写");
  }

  async function save(nextStatus: "draft" | "published") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      // 「保存草稿」只保存内容，不改变已发布主题的可见状态；
      // 真正下架走单独的 unpublish 接口。
      const statusToSend = nextStatus === "published" ? "published" : status;
      // 创作者接口不接受 status：草稿一律还是草稿，发布走审核流程
      const body = JSON.stringify(
        isCreator ? payload : { ...payload, status: statusToSend },
      );
      const response = await fetch(
        mode === "create" ? basePath : `${basePath}/${themeId}`,
        {
          method: mode === "create" ? "POST" : "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body,
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(JSON.stringify(data.details ?? data.error, null, 2));
        return;
      }
      setStatus(data.theme.status === "published" ? "published" : "draft");
      setNotice(
        nextStatus === "published"
          ? "已发布"
          : data.theme.status === "published"
            ? "内容已保存，主题仍在发布中"
            : "草稿已保存",
      );
      if (mode === "create") {
        router.replace(
          isCreator
            ? `/workspace/${data.theme.id}/edit`
            : `/admin/themes/${data.theme.id}/edit`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function unpublish() {
    if (!themeId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await adminFetch(
        `/api/admin/themes/${themeId}/unpublish`,
        { method: "POST" },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "下架失败");
        return;
      }
      setStatus("draft");
      setNotice("已下架，回到草稿状态");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  /** 创作者：保存并提交审核（先 PUT 落库，再走 submit 状态机） */
  async function submitForReview() {
    if (!themeId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await fetch(`${basePath}/${themeId}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const savedData = await saved.json().catch(() => ({}));
      if (!saved.ok) {
        setError(JSON.stringify(savedData.details ?? savedData.error, null, 2));
        return;
      }

      const submitted = await fetch(`${basePath}/${themeId}/submit`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const submittedData = await submitted.json().catch(() => ({}));
      if (!submitted.ok) {
        setError(
          JSON.stringify(submittedData.details ?? submittedData.error, null, 2),
        );
        return;
      }

      setNotice("已提交审核");
      router.replace("/workspace");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function syncJson() {
    setJsonText(JSON.stringify(payload, null, 2));
    setShowJson(true);
  }

  async function applyJson() {
    setError("");
    setNotice("");
    try {
      const parsed = JSON.parse(jsonText);
      const response = await adminFetch("/api/admin/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await response.json();
      if (!data.ok) {
        setError(JSON.stringify(data.details ?? data.error, null, 2));
        return;
      }
      setMeta({
        name: parsed.name,
        slug: parsed.slug,
        description: parsed.description,
        tags: (parsed.tags ?? []).join(", "),
        license: parsed.license,
        version: parsed.version,
        category: parsed.category ?? "other",
        price: String(parsed.price ?? 0),
        currency: parsed.currency ?? "CNY",
      });
      setTokens(parsed.tokens);
      setNotice("JSON 已应用");
    } catch (err) {
      setError(
        "JSON 解析失败：" + (err instanceof Error ? err.message : String(err)),
      );
    }
  }

  if (loading) {
    return (
      <div className="w-full px-6 py-10 sm:px-10 lg:px-16">
        <div className="skeleton h-4 w-20" />
        <div className="skeleton mt-4 h-9 w-64" />
        <div className="mt-8 grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
          <div className="space-y-5">
            {[0, 1, 2].map((index) => (
              <div key={index} className="skeleton h-52 border border-line" />
            ))}
          </div>
          <div className="skeleton h-[560px] border border-line" />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-6 pb-16 pt-8 sm:px-10 lg:px-16">
      <div className="flex items-center justify-between border-b border-line pb-4">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center gap-1.5 pr-2 text-xs text-ink-soft transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ChevronLeftIcon className="h-3.5 w-3.5" />
          返回管理
        </Link>
        <span className="eyebrow">
          {mode === "create" ? "新建主题" : "编辑主题"}
        </span>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-rule pb-5">
        <div>
          <h1 className="display text-4xl font-bold tracking-tight">
            {mode === "create" ? "新建主题" : meta.name}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-medium ${
                status === "published"
                  ? "border-[#bcded0] bg-[#eef6f1] text-[#23624f]"
                  : "border-[#e6d4b4] bg-[#faf2e4] text-[#8a6423]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 ${
                  status === "published" ? "bg-[#3f8f6f]" : "bg-[#c29346]"
                }`}
              />
              {status === "published" ? "已发布" : "草稿"}
            </span>
            <span className="text-muted">改动会实时预览 · 保存后生效</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isCreator ? (
            <>
              <button
                type="button"
                onClick={() => save("draft")}
                disabled={busy}
                className="border border-line px-4 py-2 text-sm text-ink-soft transition hover:border-rule hover:text-foreground disabled:opacity-50"
              >
                保存草稿
              </button>
              <button
                type="button"
                onClick={submitForReview}
                disabled={busy}
                className="border border-rule bg-foreground px-4 py-2 text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-50"
              >
                {busy ? "提交中…" : "保存并提交审核"}
              </button>
              <Link
                href="/workspace"
                className="inline-flex min-h-11 items-center px-2 text-sm text-muted transition hover:text-foreground"
              >
                返回工作台
              </Link>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => save("draft")}
                disabled={busy}
                className="border border-line px-4 py-2 text-sm text-ink-soft transition hover:border-rule hover:text-foreground disabled:opacity-50"
              >
                保存草稿
              </button>
              <button
                type="button"
                onClick={() => save("published")}
                disabled={busy}
                className="border border-rule bg-foreground px-4 py-2 text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-50"
              >
                {busy ? "保存中…" : "发布"}
              </button>
              {mode === "edit" && status === "published" ? (
                <button
                  type="button"
                  onClick={unpublish}
                  disabled={busy}
                  className="border border-line px-4 py-2 text-sm text-ink-soft transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                >
                  下架
                </button>
              ) : null}
              <button
                type="button"
                onClick={syncJson}
                className="border border-line px-4 py-2 text-sm text-ink-soft transition hover:border-rule hover:text-foreground"
              >
                JSON 模式
              </button>
            </>
          )}
        </div>
      </div>

      {error ? (
        <pre
          role="alert"
          className="mt-5 max-h-56 overflow-auto border border-red-200 bg-red-50 p-4 text-xs leading-6 text-red-700"
        >
          {error}
        </pre>
      ) : null}
      {rendered.error ? (
        <pre className="mt-3 max-h-40 overflow-auto border border-[#dcc3a0] bg-[#faf1e3] p-4 text-xs leading-6 text-[#8a6423]">
          {rendered.error}
        </pre>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mt-3 inline-flex items-center gap-2 border border-[#bcded0] bg-[#eef6f1] px-4 py-2 text-sm text-[#23624f]"
        >
          <CheckIcon className="h-4 w-4" />
          {notice}
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Section title="基础信息">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="名称">
                <TextInput
                  value={meta.name}
                  onChange={(value) => updateMeta("name", value)}
                  placeholder="纸感极简"
                />
              </Field>
              <Field label="slug" hint="小写字母、数字、连字符">
                <div className="flex gap-2">
                  <TextInput
                    value={meta.slug}
                    onChange={(value) => updateMeta("slug", value)}
                    placeholder="paper-minimal"
                    mono
                  />
                  <button
                    type="button"
                    onClick={makeSlug}
                    className="shrink-0 border border-line px-2 text-xs text-muted transition hover:border-rule hover:text-foreground"
                  >
                    生成
                  </button>
                </div>
              </Field>
            </div>
            <Field label="描述">
              <TextInput
                value={meta.description}
                onChange={(value) => updateMeta("description", value)}
                placeholder="米白背景、深灰正文，适合长文阅读。"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="标签" hint="逗号分隔，最多 5 个">
                <TextInput
                  value={meta.tags}
                  onChange={(value) => updateMeta("tags", value)}
                  placeholder="极简, 长文, 浅色"
                />
              </Field>
              <Field label="版本">
                <TextInput
                  value={meta.version}
                  onChange={(value) => updateMeta("version", value)}
                  placeholder="1.0.0"
                  mono
                />
              </Field>
              <Field label="许可证">
                <SelectInput
                  value={meta.license}
                  onChange={(value) => updateMeta("license", value)}
                  options={LICENSES.map((value) => ({ value, label: value }))}
                />
              </Field>
              <Field label="分类">
                <SelectInput
                  value={meta.category}
                  onChange={(value) => updateMeta("category", value)}
                  options={CATEGORIES.map((value) => ({
                    value,
                    label: CATEGORY_LABELS[value] ?? value,
                  }))}
                />
              </Field>
              <Field label="价格（分）" hint="0 = 免费">
                <div className="flex gap-2">
                  <TextInput
                    value={meta.price}
                    onChange={(value) => updateMeta("price", value)}
                    placeholder="0"
                    mono
                  />
                  <SelectInput
                    value={meta.currency}
                    onChange={(value) => updateMeta("currency", value)}
                    options={[
                      { value: "CNY", label: "CNY" },
                      { value: "USD", label: "USD" },
                    ]}
                  />
                </div>
              </Field>
            </div>
          </Section>

          <Section title="颜色">
            <div className="grid gap-4 sm:grid-cols-2">
              <ColorInput
                label="页面背景"
                value={getToken(tokens, ["page", "background"], "#faf9f7")}
                onChange={(value) => updateToken(["page", "background"], value)}
              />
              <ColorInput
                label="正文颜色"
                value={getToken(tokens, ["page", "color"], "#333333")}
                onChange={(value) => updateToken(["page", "color"], value)}
              />
              <ColorInput
                label="标题颜色"
                value={getToken(tokens, ["headings", "h2", "color"], "#1f1f1f")}
                onChange={(value) => updateToken(["headings", "h2", "color"], value)}
              />
              <ColorInput
                label="强调色"
                value={getToken(tokens, ["link", "color"], "#2f6f68")}
                onChange={(value) => updateToken(["link", "color"], value)}
              />
              <ColorInput
                label="代码块背景"
                value={getToken(tokens, ["codeBlock", "background"], "#f2f0ec")}
                onChange={(value) => updateToken(["codeBlock", "background"], value)}
              />
              <ColorInput
                label="引用背景"
                value={getToken(tokens, ["blockquote", "background"], "#f5f2ed")}
                onChange={(value) => updateToken(["blockquote", "background"], value)}
              />
              <ColorInput
                label="引用边框"
                value={
                  getToken(tokens, ["blockquote", "borderLeft"], "3px solid #d8d2c8")
                    .split(" ")
                    .pop() ?? "#d8d2c8"
                }
                onChange={(value) =>
                  updateToken(["blockquote", "borderLeft"], `3px solid ${value}`)
                }
              />
              <ColorInput
                label="表头背景"
                value={getToken(tokens, ["table", "headerBackground"], "#f2f0ec")}
                onChange={(value) =>
                  updateToken(["table", "headerBackground"], value)
                }
              />
            </div>
          </Section>

          <Section title="字体与标题">
            <div className="grid gap-4 sm:grid-cols-2">
              <RangeInput
                label="正文字号"
                value={getToken(tokens, ["page", "fontSize"], "16px")}
                min={13}
                max={20}
                step={1}
                suffix="px"
                onChange={(value) => updateToken(["page", "fontSize"], value)}
              />
              <RangeInput
                label="正文行高"
                value={getToken(tokens, ["page", "lineHeight"], "1.9")}
                min={1.5}
                max={2.4}
                step={0.05}
                suffix=""
                onChange={(value) => updateToken(["page", "lineHeight"], value)}
              />
              <RangeInput
                label="H1 字号"
                value={getToken(tokens, ["headings", "h1", "fontSize"], "26px")}
                min={20}
                max={36}
                step={1}
                suffix="px"
                onChange={(value) =>
                  updateToken(["headings", "h1", "fontSize"], value)
                }
              />
              <RangeInput
                label="H2 字号"
                value={getToken(tokens, ["headings", "h2", "fontSize"], "22px")}
                min={18}
                max={30}
                step={1}
                suffix="px"
                onChange={(value) =>
                  updateToken(["headings", "h2", "fontSize"], value)
                }
              />
              <RangeInput
                label="H3 字号"
                value={getToken(tokens, ["headings", "h3", "fontSize"], "18px")}
                min={15}
                max={24}
                step={1}
                suffix="px"
                onChange={(value) =>
                  updateToken(["headings", "h3", "fontSize"], value)
                }
              />
              <Field label="标题风格">
                <SelectInput
                  value={headingStyle}
                  onChange={applyHeadingStyle}
                  options={[
                    { value: "left", label: "左侧竖线" },
                    { value: "underline", label: "下划线" },
                    { value: "none", label: "无装饰" },
                  ]}
                />
              </Field>
              <Field label="正文字体">
                <SelectInput
                  value={getToken(tokens, ["page", "fontFamily"], FONT_STACKS[0])}
                  onChange={(value) => updateToken(["page", "fontFamily"], value)}
                  options={FONT_OPTIONS}
                />
              </Field>
            </div>
          </Section>

          <Section title="区域间距">
            {parsedTokens.success ? (
              <RegionSpacingEditor tokens={parsedTokens.data} onChange={setTokens} />
            ) : (
              <p className="text-xs leading-5 text-muted">
                主题样式值不合法，请先修正上方校验错误，再调整区域间距。
              </p>
            )}
          </Section>

          <Section title="组件">
            <div className="grid gap-4 sm:grid-cols-2">
              <RangeInput
                label="代码块圆角"
                value={getToken(tokens, ["codeBlock", "borderRadius"], "6px")}
                min={0}
                max={16}
                step={1}
                suffix="px"
                onChange={(value) =>
                  updateToken(["codeBlock", "borderRadius"], value)
                }
              />
              <Field label="代码块外框">
                <SelectInput
                  value={getToken(tokens, ["codeBlock", "frame"], "plain")}
                  onChange={(value) => updateToken(["codeBlock", "frame"], value)}
                  options={[
                    { value: "plain", label: "普通" },
                    { value: "mac", label: "Mac 窗口（三个圆点）" },
                  ]}
                />
              </Field>
              <Field label="语法高亮">
                <SelectInput
                  value={getToken(tokens, ["codeBlock", "highlight"], "on")}
                  onChange={(value) =>
                    updateToken(["codeBlock", "highlight"], value)
                  }
                  options={[
                    { value: "on", label: "开启（按背景自动配色）" },
                    { value: "off", label: "关闭" },
                  ]}
                />
              </Field>
              <Field label="页面内边距">
                <TextInput
                  value={getToken(tokens, ["page", "padding"], "28px 20px")}
                  onChange={(value) => updateToken(["page", "padding"], value)}
                  placeholder="28px 20px"
                  mono
                />
              </Field>
              <Field label="表格边框色">
                <ColorInput
                  label=""
                  value={getToken(tokens, ["table", "borderColor"], "#e5e0d8")}
                  onChange={(value) =>
                    updateToken(["table", "borderColor"], value)
                  }
                />
              </Field>
            </div>
          </Section>

          {showJson ? (
            <Section title="JSON 高级模式">
              <p className="mb-3 text-xs leading-5 text-muted">
                直接编辑完整主题 JSON。点击「应用 JSON」会先经过服务端校验。
              </p>
              <textarea
                value={jsonText}
                onChange={(event) => setJsonText(event.target.value)}
                spellCheck={false}
                className="h-72 w-full resize-y border border-line bg-[#1f1c18] p-4 font-mono text-xs leading-6 text-[#f1e9dd] outline-none focus:border-accent"
              />
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={applyJson}
                  className="border border-rule bg-foreground px-3 py-2 text-xs font-medium text-background transition hover:bg-accent-strong"
                >
                  应用 JSON
                </button>
                <button
                  type="button"
                  onClick={() => setShowJson(false)}
                  className="border border-line px-3 py-2 text-xs text-muted transition hover:border-rule hover:text-foreground"
                >
                  收起
                </button>
              </div>
            </Section>
          ) : null}

          <Section title="预览内容">
            <p className="mb-3 text-xs leading-5 text-muted">
              可以粘贴你自己的文章，实时看主题效果。不会保存到主题里。
            </p>
            <textarea
              value={markdown}
              onChange={(event) => setMarkdown(event.target.value)}
              spellCheck={false}
              className="h-40 w-full resize-y border border-line bg-background p-3 font-mono text-xs leading-6 outline-none focus:border-accent"
            />
          </Section>
        </div>

        <div className="h-fit lg:sticky lg:top-24">
          <div className="border border-line bg-[#e8e3d7] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between px-1">
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-ink-soft">
                Live Preview
              </p>
              <p className="text-xs text-muted">390px</p>
            </div>
            <ThemePreview html={rendered.html} />
          </div>
          <p className="mt-3 text-center text-xs text-muted">
            模拟手机阅读宽度 · 不会保存预览内容
          </p>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border border-line bg-card p-5">
      <h2 className="mb-4 flex items-baseline gap-2 border-b border-line pb-2">
        <span className="h-1.5 w-1.5 bg-accent" />
        <span className="display text-base font-bold">{title}</span>
      </h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink-soft">{label}</span>
        {hint ? <span className="text-[10px] text-muted/80">{hint}</span> : null}
      </div>
      {children}
    </label>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  mono = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  mono?: boolean;
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className={`h-10 w-full min-w-0 border border-line bg-background px-3 text-sm outline-none transition focus:border-accent ${
        mono ? "font-mono text-xs" : ""
      }`}
    />
  );
}

function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full border border-line bg-background px-3 text-sm outline-none transition focus:border-accent"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
  }
  const valid = draft.trim() === "" || isThemeColor(draft);
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
  return (
    <label className="block">
      {label ? <span className="mb-1.5 block text-xs text-muted">{label}</span> : null}
      <div className="flex items-center gap-2">
        <label
          className="relative grid h-10 w-10 shrink-0 cursor-pointer place-items-center overflow-hidden border border-line transition hover:border-rule"
          style={{ background: hex }}
          title={label ? `${label} 取色器` : "取色器"}
        >
          <input
            type="color"
            value={hex}
            onChange={(event) => onChange(event.target.value)}
            aria-label={label ? `${label} 取色器` : "取色器"}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <input
          value={draft}
          aria-label={label ? `${label}色值` : "色值"}
          aria-invalid={!valid}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            if (isThemeColor(next)) onChange(next);
          }}
          onBlur={() => {
            if (!isThemeColor(draft)) setDraft(value);
          }}
          className={`h-10 min-w-0 flex-1 border bg-background px-3 font-mono text-xs outline-none transition focus:border-accent ${
            valid ? "border-line" : "border-red-400"
          }`}
        />
      </div>
      {!valid ? (
        <span role="alert" className="mt-1 block text-[11px] text-red-600">
          颜色格式不合法，预览保留上一次有效值
        </span>
      ) : null}
    </label>
  );
}

function RangeInput({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: string) => void;
}) {
  const numeric = parseFloat(String(value).replace(/[^\d.-]/g, ""));
  const safe = Number.isFinite(numeric) ? numeric : min;
  return (
    <label className="block">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink-soft">{label}</span>
        <span className="bg-[#efe9dc] px-1.5 py-0.5 font-mono text-[11px] text-ink-soft">
          {value}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={safe}
        onChange={(event) => onChange(`${event.target.value}${suffix}`)}
        className="h-1 w-full cursor-pointer appearance-none bg-line accent-accent"
      />
    </label>
  );
}
