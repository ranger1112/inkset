"use client";

import { useRef, useState } from "react";
import { SendIcon, XIcon } from "@/components/icons";
import { compressForWeChat, type LocalImage } from "@/lib/local-images";
import type { ThemeTokens } from "@/lib/theme-schema";

type PreviewImage = LocalImage & { url: string };
type Config = { enabled: boolean; mock: boolean; accountName: string; reason: string };
type SyncState = {
  mediaId: string | null;
  status: string;
  title: string;
  author: string;
  digest: string;
  lastSyncedAt: string | null;
  error: string | null;
};

function firstHeading(markdown: string) {
  const line = markdown.split(/\r?\n/).find((item) => /^#\s+/.test(item.trim()));
  return line ? line.replace(/^#\s+/, "").replace(/[*_`~]/g, "").trim().slice(0, 32) : "";
}

function excerpt(markdown: string) {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/[*_~`>#-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function syncedLabel(value: string | null) {
  if (!value) return "";
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? time.toLocaleString("zh-CN") : "";
}

/**
 * 首版同步面板：先把云草稿保存，再把正文图/封面和最终 HTML 交给服务端。
 * 微信端只创建或更新草稿，发布仍由作者在公众号后台确认。
 */
export function WeChatSyncButton({
  markdown,
  tokens,
  images,
  missing,
  userName,
  ensureDraft,
}: {
  markdown: string;
  tokens: ThemeTokens;
  images: PreviewImage[];
  missing: number;
  userName: string;
  ensureDraft: () => Promise<{ id: string; updatedAt: string } | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [sync, setSync] = useState<SyncState | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [digest, setDigest] = useState("");
  const [coverId, setCoverId] = useState("");
  const [removeFirstHeading, setRemoveFirstHeading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [forceNew, setForceNew] = useState(false);

  async function open() {
    setTitle(firstHeading(markdown) || "无标题文章");
    setAuthor(userName.slice(0, 16));
    setDigest(excerpt(markdown));
    setCoverId(images[0]?.id ?? "");
    setRemoveFirstHeading(true);
    setError("");
    setNotice("");
    setForceNew(false);
    setSync(null);
    setBusy(false);
    setLoading(true);
    dialog.current?.showModal();
    try {
      const configResponse = await fetch("/api/wechat/config", { credentials: "same-origin" });
      const configData = (await configResponse.json()) as Config;
      setConfig(configData);
      if (!configData.enabled) return;
      const saved = await ensureDraft();
      if (!saved) {
        setError("当前草稿还没有保存到云端，暂时不能同步。");
        return;
      }
      const stateResponse = await fetch(
        `/api/wechat/sync?draftId=${encodeURIComponent(saved.id)}`,
        { credentials: "same-origin" },
      );
      const stateData = (await stateResponse.json()) as { sync: SyncState | null };
      if (stateData.sync) {
        setSync(stateData.sync);
        if (stateData.sync.title) setTitle(stateData.sync.title);
        if (stateData.sync.author) setAuthor(stateData.sync.author);
        if (stateData.sync.digest) setDigest(stateData.sync.digest);
      }
    } catch {
      setError("读取公众号配置失败，请稍后再试。");
    } finally {
      setLoading(false);
    }
  }

  async function submit(nextForceNew = forceNew) {
    if (busy || !config?.enabled) return;
    if (missing > 0) {
      setError(`本机缺少 ${missing} 张图片，请先在图片面板补回。`);
      return;
    }
    if (!coverId) {
      setError("请先插入一张本机图片并选择为封面。");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      // 每次提交都先保存当前正文，不能复用打开面板时的旧云草稿快照。
      const saved = await ensureDraft();
      if (!saved) throw new Error("草稿保存失败，请先处理云草稿状态。");
      const payloadImages: { id: string; dataUrl: string; name: string }[] = [];
      for (const image of images) {
        const compressed = await compressForWeChat(image.blob);
        payloadImages.push({ id: image.id, dataUrl: compressed.dataUrl, name: image.name });
      }
      const response = await fetch("/api/wechat/sync", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: saved.id,
          title,
          author,
          digest,
          coverImageId: coverId,
          removeFirstHeading,
          tokens,
          images: payloadImages,
          forceNew: nextForceNew,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        mediaId?: string;
        accountName?: string;
        lastSyncedAt?: string;
      };
      if (!response.ok) {
        if (data.code === "remote_changed") {
          setSync((current) => current ? { ...current, status: "conflict" } : current);
          setError("微信端已有改动。请打开公众号后台查看，或另存为新草稿。");
          setForceNew(false);
          return;
        }
        throw new Error(data.error || "同步失败");
      }
      setForceNew(false);
      setNotice(`已${nextForceNew ? "另存为" : sync?.mediaId ? "更新" : "创建"}微信草稿${config.mock ? "（模拟）" : ""}`);
      setSync((current) => ({
        mediaId: data.mediaId ?? current?.mediaId ?? null,
        status: "synced",
        title,
        author,
        digest,
        lastSyncedAt: data.lastSyncedAt ?? new Date().toISOString(),
        error: null,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "同步失败，请稍后再试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void open()}
        aria-haspopup="dialog"
        aria-label="同步到公众号"
        title="把当前排版和图片同步到公众号草稿箱"
        className="inline-flex h-9 shrink-0 items-center gap-1.5 border border-line px-2 text-[11px] text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <SendIcon className="h-4 w-4" />
        <span>同步</span>
      </button>

      <dialog
        ref={dialog}
        aria-label="同步到公众号"
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) event.currentTarget.close();
        }}
        className="m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto border border-line bg-background p-0 text-xs text-foreground shadow-lift backdrop:bg-black/25"
      >
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <h2 className="display text-base font-bold">同步到公众号</h2>
            <p className="mt-0.5 text-[10px] text-muted">
              {config?.mock ? "模拟模式 · 不会写入真实公众号" : "只创建/更新草稿，发布仍需在公众号后台确认"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            disabled={busy}
            aria-label="关闭同步面板"
            className="inline-flex h-8 w-8 items-center justify-center text-muted hover:text-foreground disabled:opacity-40"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </header>

        {loading ? (
          <p className="px-4 py-8 text-center text-muted">正在读取公众号配置…</p>
        ) : config && !config.enabled ? (
          <div className="px-4 py-8 text-center">
            <p className="font-medium text-foreground">当前不可同步</p>
            <p className="mt-2 leading-5 text-muted">{config.reason || "部署端还没有配置公众号。"}</p>
          </div>
        ) : (
          <div className="space-y-3 px-4 py-3">
            <div className="flex items-center justify-between border border-line bg-card px-3 py-2">
              <span>目标公众号</span>
              <span className="font-medium text-foreground">{config?.accountName}</span>
            </div>
            {sync?.status === "synced" ? (
              <p className="text-[11px] text-muted">
                上次同步：{syncedLabel(sync.lastSyncedAt)}，再次同步会更新同一篇微信草稿。
              </p>
            ) : null}
            <label className="block">
              <span className="font-medium">标题</span>
              <input
                value={title}
                maxLength={32}
                aria-label="文章标题"
                onChange={(event) => setTitle(event.target.value)}
                className="mt-1 h-9 w-full border border-line bg-card px-2 outline-none focus:border-accent"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="font-medium">作者</span>
                <input
                  value={author}
                  maxLength={16}
                  aria-label="文章作者"
                  onChange={(event) => setAuthor(event.target.value)}
                  className="mt-1 h-9 w-full border border-line bg-card px-2 outline-none focus:border-accent"
                />
              </label>
              <label className="block">
                <span className="font-medium">摘要</span>
                <input
                  value={digest}
                  maxLength={120}
                  aria-label="文章摘要"
                  onChange={(event) => setDigest(event.target.value)}
                  className="mt-1 h-9 w-full border border-line bg-card px-2 outline-none focus:border-accent"
                />
              </label>
            </div>
            <label className="flex items-start gap-2 text-[11px] leading-4 text-muted">
              <input
                type="checkbox"
                checked={removeFirstHeading}
                onChange={(event) => setRemoveFirstHeading(event.target.checked)}
                className="mt-0.5"
              />
              从正文移除第一个一级标题（已用作标题时避免重复）
            </label>

            <div>
              <span className="font-medium">封面</span>
              {images.length ? (
                <div className="mt-1 grid max-h-32 grid-cols-4 gap-2 overflow-y-auto">
                  {images.map((image) => (
                    <label key={image.id} className={`relative cursor-pointer border ${coverId === image.id ? "border-accent" : "border-line"}`}>
                      <input
                        type="radio"
                        name="wechat-cover"
                        checked={coverId === image.id}
                        onChange={() => setCoverId(image.id)}
                        className="sr-only"
                      />
                      {/* 本机图片地址由工作台管理。 */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image.url} alt="" className="h-16 w-full object-cover" />
                      <span className="block truncate px-1 py-0.5 text-[9px] text-muted" title={image.name}>{image.name}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-muted">正文还没有本机图片，请先插入一张作为封面。</p>
              )}
            </div>

            {missing > 0 ? <p className="text-[11px] text-red-600">本机缺少 {missing} 张图片，请先补回。</p> : null}
            {notice ? <p role="status" className="border border-[#bcded0] bg-[#eef6f1] px-3 py-2 text-[11px] text-[#23624f]">{notice}</p> : null}
            {error ? <p role="alert" className="border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">{error}</p> : null}
            {sync?.mediaId ? (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <a href="https://mp.weixin.qq.com/" target="_blank" rel="noreferrer" className="underline underline-offset-4">打开公众号后台</a>
                <button type="button" onClick={() => void submit(true)} disabled={busy || missing > 0} className="underline underline-offset-4 disabled:opacity-40">
                  另存为新草稿
                </button>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void submit(false)}
              disabled={busy || !title.trim() || !coverId || missing > 0}
              className="h-10 w-full border border-rule bg-foreground text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-40"
            >
              {busy ? "正在同步…" : sync?.mediaId ? "更新微信草稿" : "创建微信草稿"}
            </button>
            <p className="text-[10px] leading-4 text-muted">
              同步前会先保存云端草稿；正文图压缩后上传，封面使用永久素材。公众号仅提供读写接口，检查后到写入前仍可能有并发编辑。
            </p>
          </div>
        )}
      </dialog>
    </>
  );
}
