"use client";

import { useRef, useState, type FormEvent } from "react";
import { IconButton } from "@/components/IconButton";
import { CopyIcon, DownloadIcon, ImageIcon, XIcon } from "@/components/icons";
import { copyLocalImage, IMAGE_ACCEPT, type LocalImage } from "@/lib/local-images";

export function ImageMenu({
  images,
  disabled,
  onFiles,
  onInsert,
}: {
  images: (LocalImage & { url: string })[];
  disabled: boolean;
  onFiles: (files: File[]) => void;
  onInsert: (markdown: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function insertUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const data = new FormData(event.currentTarget);
    const address = String(data.get("address")).trim();
    if (!/^https:\/\//i.test(address) || !URL.canParse(address)) {
      setError("请输入以 https:// 开头的图片直链。");
      return;
    }
    const url = new URL(address).href.replaceAll("\\", "%5C");
    const alt = String(data.get("alt")).trim().replace(/[\\[\]]/g, "\\$&");
    dialog.current?.close();
    event.currentTarget.reset();
    onInsert(`![${alt}](<${url}>)`);
  }

  async function copy(image: LocalImage) {
    try {
      await copyLocalImage(image.blob);
      setNotice(`已复制「${image.name}」`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "复制失败，请下载原图。");
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="插入图片"
        aria-haspopup="dialog"
        title="选择图片或输入图片地址，也可在正文粘贴、拖放图片"
        disabled={disabled}
        onClick={() => {
          setError("");
          setNotice("");
          dialog.current?.showModal();
        }}
        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 border border-line px-2 text-xs text-ink-soft hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
      >
        <ImageIcon className="h-4 w-4" />
        <span>图片</span>
      </button>
      <dialog
        ref={dialog}
        aria-label="插入图片"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="m-auto max-h-[85dvh] w-[min(23rem,calc(100vw-2rem))] overflow-y-auto border border-line bg-background p-0 text-xs text-foreground shadow-lift backdrop:bg-black/25"
      >
        <div>
          <header className="flex items-center justify-between border-b border-line px-3 py-2">
            <h2 className="font-medium">插入图片</h2>
            <IconButton label="关闭图片面板" variant="ghost" size="sm" onClick={() => dialog.current?.close()}>
              <XIcon className="h-4 w-4" />
            </IconButton>
          </header>
          <div className="space-y-2 px-3 py-3">
            <input
              ref={picker}
              type="file"
              accept={IMAGE_ACCEPT}
              multiple
              hidden
              disabled={disabled}
              aria-label="选择本机图片"
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                if (disabled || !files.length) return;
                dialog.current?.close();
                onFiles(files);
              }}
            />
            <button
              type="button"
              disabled={disabled}
              onClick={() => picker.current?.click()}
              className="inline-flex h-10 w-full items-center justify-center gap-2 bg-foreground font-medium text-background hover:bg-accent-strong disabled:opacity-40"
            >
              <ImageIcon className="h-4 w-4" />
              选择图片
            </button>
            <p className="text-[11px] text-muted">本机图片仅存当前浏览器，单张最多 10 MB。</p>
          </div>
          <form onSubmit={insertUrl} className="space-y-2 border-t border-line p-3">
            <label className="block font-medium" htmlFor="image-address">网络图片</label>
            <input
              id="image-address"
              name="address"
              inputMode="url"
              aria-label="图片地址"
              placeholder="https://…"
              onChange={() => setError("")}
              className="h-9 w-full border border-line bg-card px-2 outline-none focus:border-accent"
            />
            <div className="flex gap-2">
              <input
                name="alt"
                aria-label="图片说明"
                placeholder="图片说明（选填）"
                className="h-9 min-w-0 flex-1 border border-line bg-card px-2 outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={disabled}
                className="h-9 shrink-0 border border-rule px-3 hover:bg-card disabled:opacity-40"
              >
                插入网络图片
              </button>
            </div>
            {error && <p role="alert" className="text-red-600">{error}</p>}
          </form>
          {images.length > 0 && (
            <section className="border-t border-line p-3">
              <h3 className="font-medium">本文的本机图片</h3>
              {notice && <p role="status" className="mt-1 break-all text-muted">{notice}</p>}
              <ul className="mt-1 divide-y divide-line">
                {images.map((image) => (
                  <li key={image.id} className="flex items-center gap-2 py-2">
                    {/* 本机 Blob 地址由工作台管理。 */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image.url} alt="" loading="lazy" className="h-10 w-12 shrink-0 bg-card object-contain" />
                    <span className="min-w-0 flex-1 truncate" title={image.name}>{image.name}</span>
                    <IconButton label={`复制图片 ${image.name}`} onClick={() => void copy(image)}>
                      <CopyIcon className="h-4 w-4" />
                    </IconButton>
                    <a
                      href={image.url}
                      download={image.name}
                      aria-label={`下载原图 ${image.name}`}
                      title="下载原图"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-line text-ink-soft hover:border-rule hover:text-foreground"
                    >
                      <DownloadIcon className="h-4 w-4" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </dialog>
    </>
  );
}
