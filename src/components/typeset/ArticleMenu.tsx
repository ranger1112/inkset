"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, FileTextIcon } from "@/components/icons";
import type { GuestDraftSummary } from "@/components/typeset/useArticleDraft";

function relativeTime(value: string) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "";
  const diff = Math.max(0, Date.now() - time);
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(time).toLocaleDateString("zh-CN", {
    month: "numeric",
    day: "numeric",
  });
}

/**
 * 文章身份菜单：当前标题、保存位置、新建、沿用排版和最近草稿。
 * 未登录草稿按文档独立存在本机，菜单是显式切换入口，避免误以为换主题就是换文章。
 */
export function ArticleMenu({
  title,
  currentId,
  drafts,
  themes,
  onNew,
  onClone,
  onOpen,
}: {
  title: string;
  currentId: string | null;
  drafts: GuestDraftSummary[];
  themes: { slug: string; name: string }[];
  onNew: () => void;
  onClone: () => void;
  onOpen: (draft: GuestDraftSummary) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const recent = drafts.filter((draft) => draft.id !== currentId).slice(0, 5);
  const themeName = (slug: string) =>
    themes.find((item) => item.slug === slug)?.name ?? slug;

  function closeMenu() {
    setOpen(false);
  }

  function run(action: () => void) {
    closeMenu();
    action();
  }

  useEffect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() =>
      menuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus(),
    );

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      closeMenu();
      requestAnimationFrame(() => triggerRef.current?.focus());
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (
      event.key !== "ArrowDown" &&
      event.key !== "ArrowUp" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']") ?? [],
    );
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? (current + 1 + items.length) % items.length
            : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`文章菜单，当前${title}`}
        title={`${title} · 本机草稿`}
        className="inline-flex h-9 max-w-[11rem] items-center gap-1.5 border border-line px-2 text-xs text-ink-soft transition hover:border-rule hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:max-w-[15rem]"
      >
        <FileTextIcon className="h-4 w-4 shrink-0" />
        <span className="truncate">{title}</span>
        <ChevronDownIcon
          className={`h-3.5 w-3.5 shrink-0 text-muted transition ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="文章菜单"
          onKeyDown={onMenuKeyDown}
          className="absolute bottom-full left-0 z-50 mb-1 w-72 border border-line bg-background shadow-lift"
        >
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-xs font-medium text-foreground">{title}</p>
            <p className="mt-0.5 text-[10px] text-muted">本机草稿 · 自动保存在此浏览器</p>
          </div>

          <div className="border-b border-line p-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => run(onNew)}
              className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-xs text-ink-soft transition hover:bg-card hover:text-foreground focus:bg-card focus:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
            >
              <span className="font-medium text-foreground">新建文章</span>
              <span className="text-[10px] text-muted">空白正文，使用当前主题默认样式</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => run(onClone)}
              className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-xs text-ink-soft transition hover:bg-card hover:text-foreground focus:bg-card focus:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
            >
              <span className="font-medium text-foreground">沿用此排版写新稿</span>
              <span className="text-[10px] text-muted">复制当前样式，不带走正文和撤销记录</span>
            </button>
          </div>

          {recent.length ? (
            <div className="max-h-56 overflow-y-auto p-1">
              <p className="px-3 pb-1 pt-1 text-[10px] tracking-wide text-muted">
                最近草稿
              </p>
              {recent.map((draft) => (
                <button
                  key={draft.id}
                  type="button"
                  role="menuitem"
                  onClick={() => run(() => onOpen(draft))}
                  className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-xs text-ink-soft transition hover:bg-card hover:text-foreground focus:bg-card focus:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                >
                  <span className="max-w-full truncate font-medium text-foreground">
                    {draft.title}
                  </span>
                  <span className="text-[10px] text-muted">
                    {themeName(draft.themeSlug)} · {relativeTime(draft.updatedAt)}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
