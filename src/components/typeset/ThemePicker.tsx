"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon, SearchIcon } from "@/components/icons";

type ThemeOption = { slug: string; name: string };

/**
 * 顶栏主题选择器：标题本身就是入口。
 *
 * 主题会越来越多，所以用可搜索的 listbox，而不是一个越来越长的 select。
 * 键盘集中在搜索框：上下键移动高亮，Enter 选中，Esc 关闭；鼠标直接点选项。
 */
export function ThemePicker({
  current,
  themes,
  disabled = false,
  onSelect,
}: {
  current: { slug: string; name: string };
  themes: ThemeOption[];
  disabled?: boolean;
  onSelect: (slug: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const instanceId = useId().replace(/:/g, "");
  const listId = `theme-list-${instanceId}`;
  const optionId = (slug: string) => `theme-option-${instanceId}-${slug}`;

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return themes;
    return themes.filter((item) =>
      `${item.name} ${item.slug}`.toLowerCase().includes(keyword),
    );
  }, [query, themes]);

  const effectiveIndex = filtered.length
    ? Math.min(activeIndex, filtered.length - 1)
    : -1;

  function closePicker() {
    setOpen(false);
    setQuery("");
  }

  function openPicker() {
    if (disabled || themes.length < 2) return;
    const currentIndex = themes.findIndex((item) => item.slug === current.slug);
    setActiveIndex(currentIndex >= 0 ? currentIndex : 0);
    setQuery("");
    setOpen(true);
  }

  function chooseTheme(slug: string) {
    closePicker();
    if (slug !== current.slug) onSelect(slug);
  }

  useEffect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() => inputRef.current?.focus());

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) closePicker();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closePicker();
        // 搜索框随后卸载，焦点要回到触发器，而不是掉到 body。
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    }
    function onFocusIn(event: FocusEvent) {
      if (!rootRef.current?.contains(event.target as Node)) closePicker();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [open]);

  if (themes.length < 2) {
    return (
      <h1
        className="display min-w-0 truncate text-base font-bold tracking-tight"
        data-theme-picker
        data-theme-current={current.slug}
      >
        {current.name}
      </h1>
    );
  }

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) =>
        filtered.length ? (index + 1) % filtered.length : 0,
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) =>
        filtered.length ? (index - 1 + filtered.length) % filtered.length : 0,
      );
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, filtered.length - 1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const item = effectiveIndex >= 0 ? filtered[effectiveIndex] : null;
      if (item) chooseTheme(item.slug);
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <h1 className="display min-w-0 text-base font-bold tracking-tight">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => (open ? closePicker() : openPicker())}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={`切换主题，当前${current.name}`}
          title="切换主题"
          data-theme-picker
          data-theme-current={current.slug}
          className="group inline-flex min-w-0 max-w-full items-center gap-1.5 text-left transition hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="truncate">{current.name}</span>
          <ChevronDownIcon
            className={`h-3.5 w-3.5 shrink-0 text-muted transition group-hover:text-accent ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      </h1>

      {open ? (
        <div className="absolute left-0 top-full z-50 mt-1 w-64 border border-line bg-background shadow-lift sm:w-72">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <SearchIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                // 搜索词变化后从第一条重新高亮；打开时由 openPicker 定位当前主题。
                setActiveIndex(0);
              }}
              onKeyDown={onSearchKeyDown}
              role="combobox"
              aria-label="搜索并切换主题"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                effectiveIndex >= 0 ? optionId(filtered[effectiveIndex].slug) : undefined
              }
              placeholder="搜索主题…"
              autoComplete="off"
              spellCheck={false}
              className="h-7 w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted"
            />
          </div>

          {filtered.length ? (
            <ul
              id={listId}
              role="listbox"
              aria-label="主题列表"
              className="max-h-64 overflow-y-auto py-1"
            >
              {filtered.map((item, index) => {
                const selected = item.slug === current.slug;
                return (
                  <li
                    key={item.slug}
                    id={optionId(item.slug)}
                    role="option"
                    aria-selected={selected}
                    data-theme-slug={item.slug}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => chooseTheme(item.slug)}
                    className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition ${
                      index === effectiveIndex
                        ? "bg-card text-foreground"
                        : "text-ink-soft"
                    } ${selected ? "font-medium" : ""}`}
                  >
                    <span className="truncate">{item.name}</span>
                    {selected ? (
                      <CheckIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-3 py-4 text-center text-xs text-muted">
              没有匹配的主题
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
