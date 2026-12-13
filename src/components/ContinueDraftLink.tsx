"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { FileTextIcon } from "@/components/icons";

type StoredDraft = {
  id: string;
  title: string;
  themeSlug: string;
  updatedAt: string;
};

let cachedRaw: string | null | undefined;
let cachedDraft: StoredDraft | null = null;

function latestDraft(): StoredDraft | null {
  try {
    const raw = window.localStorage.getItem("inkset:guest:draft-index");
    // useSyncExternalStore 要求快照在未变化时保持同一引用。
    if (raw === cachedRaw) return cachedDraft;
    cachedRaw = raw;
    const parsed = JSON.parse(raw ?? "[]");
    cachedDraft = Array.isArray(parsed)
      ? (parsed
          .filter(
            (item): item is StoredDraft =>
              Boolean(item) &&
              typeof item.id === "string" &&
              typeof item.title === "string" &&
              typeof item.themeSlug === "string" &&
              typeof item.updatedAt === "string",
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null)
      : null;
    return cachedDraft;
  } catch {
    cachedRaw = undefined;
    cachedDraft = null;
    return null;
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function updatedLabel(value: string) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "";
  const diff = Math.max(0, Date.now() - time);
  if (diff < 60_000) return "刚刚编辑";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前编辑`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前编辑`;
  return `${new Date(time).toLocaleDateString("zh-CN")} 编辑`;
}

/**
 * 首页只在本机有未登录草稿时出现。读取放在挂载后，避免服务端渲染
 * 访问不到 localStorage 造成 hydration 不一致。
 */
export function ContinueDraftLink() {
  const draft = useSyncExternalStore(subscribe, latestDraft, () => null);

  if (!draft) return null;

  return (
    <Link
      href={`/typeset/${draft.themeSlug}?local=${draft.id}`}
      className="mt-3 inline-flex max-w-full items-center gap-2 border border-line bg-card px-3 py-2 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <FileTextIcon className="h-4 w-4 shrink-0 text-accent" />
      <span className="font-medium text-foreground">继续上次排版</span>
      <span className="truncate">{draft.title}</span>
      <span className="hidden shrink-0 text-muted sm:inline">
        {updatedLabel(draft.updatedAt)}
      </span>
    </Link>
  );
}
