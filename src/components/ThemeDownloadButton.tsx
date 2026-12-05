"use client";

import { useState } from "react";
import { DownloadIcon } from "@/components/icons";

export function ThemeDownloadButton({ slug }: { slug: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/themes/${slug}/download`, {
        method: "POST",
      });
      if (!response.ok) {
        throw new Error(await response.text());
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${slug}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError("下载失败，请稍后重试");
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className="group inline-flex h-12 w-full items-center justify-between gap-2 border border-rule bg-foreground px-5 text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-60"
      >
        <span className="inline-flex items-center gap-2">
          <DownloadIcon className="h-4 w-4" />
          {busy ? "下载中…" : "下载主题 JSON"}
        </span>
        <span className="font-mono text-[10px] opacity-60 transition group-hover:translate-x-0.5">
          .json
        </span>
      </button>
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
