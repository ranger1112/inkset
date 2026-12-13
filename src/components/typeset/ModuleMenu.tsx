"use client";

import { useEffect, useRef, useState } from "react";
import {
  BlocksIcon,
  SearchIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons";
import {
  deleteMarkdownModule,
  listMarkdownModules,
  moduleNameFromMarkdown,
  saveMarkdownModule,
  type MarkdownModule,
} from "@/lib/markdown-modules";

/**
 * 可复用 Markdown 模块。暂存本机，不依赖账号或后端；
 * 插入动作交给正文编辑器处理，因此仍会进入现有撤销/保存链路。
 */
export function ModuleMenu({
  markdown,
  selection,
  onInsert,
}: {
  markdown: string;
  selection: { start: number; end: number };
  onInsert: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [modules, setModules] = useState<MarkdownModule[]>([]);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const selectedText = markdown.slice(
    Math.max(0, selection.start),
    Math.max(0, selection.end),
  );
  const selected = selectedText.trim();
  const filtered = modules.filter((module) => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return true;
    return `${module.name} ${module.markdown}`.toLowerCase().includes(keyword);
  });

  useEffect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() => panelRef.current?.focus());
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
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

  function openMenu() {
    setModules(listMarkdownModules());
    setQuery("");
    setName(moduleNameFromMarkdown(selected));
    setNotice("");
    setError("");
    setOpen(true);
  }

  function save() {
    if (!selected) {
      setError("先在正文里选中一段 Markdown。");
      return;
    }
    const saved = saveMarkdownModule(name || moduleNameFromMarkdown(selected), selected);
    if (!saved) {
      setError("浏览器无法写入本机存储，模块没有保存。");
      return;
    }
    setModules(listMarkdownModules());
    setError("");
    setNotice(`已保存模块「${saved.name}」`);
    setName(saved.name);
  }

  function remove(module: MarkdownModule) {
    if (!deleteMarkdownModule(module.id)) {
      setError("浏览器无法写入本机存储，删除没有生效。");
      return;
    }
    setModules(listMarkdownModules());
    setNotice(`已删除模块「${module.name}」`);
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? setOpen(false) : openMenu())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="可复用模块"
        title="保存选中正文为模块，或插入已有模块"
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 border px-2 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          open
            ? "border-rule bg-foreground text-background"
            : "border-line text-ink-soft hover:border-rule hover:text-foreground"
        }`}
      >
        <BlocksIcon className="h-4 w-4" />
        <span>模块</span>
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="可复用模块"
          tabIndex={-1}
          className="fixed inset-x-3 bottom-24 z-50 flex max-h-[min(70vh,32rem)] flex-col border border-line bg-background shadow-lift focus:outline-none sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-1 sm:w-[min(21rem,calc(100vw-2rem))]"
        >
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div>
              <p className="text-xs font-medium text-foreground">可复用模块</p>
              <p className="mt-0.5 text-[10px] text-muted">
                暂存在本机 · 插入后进入当前正文
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭可复用模块"
              className="inline-flex h-7 w-7 items-center justify-center text-muted transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="border-b border-line px-3 py-2.5">
            <p className="eyebrow">保存选中</p>
            {selected ? (
              <>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  aria-label="模块名称"
                  placeholder="模块名称"
                  className="mt-2 h-8 w-full border border-line bg-background px-2 text-xs outline-none focus:border-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                />
                <button
                  type="button"
                  onClick={save}
                  className="mt-2 h-8 w-full border border-rule bg-foreground text-xs font-medium text-background transition hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  保存选中（{selected.length} 字）
                </button>
              </>
            ) : (
              <p className="mt-1.5 text-[11px] leading-4 text-muted">
                先在正文中选中一段 Markdown，再打开这里保存。
              </p>
            )}
            {notice ? (
              <p role="status" className="mt-2 text-[11px] text-[#23624f]">
                {notice}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="mt-2 text-[11px] text-red-600">
                {error}
              </p>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {modules.length > 3 ? (
              <div className="flex items-center gap-2 border-b border-line px-3 py-2">
                <SearchIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
                <input
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="搜索模块"
                  placeholder="搜索模块…"
                  className="h-7 w-full bg-transparent text-xs outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
                />
              </div>
            ) : null}

            {filtered.length ? (
              <ul>
                {filtered.map((module) => (
                  <li
                    key={module.id}
                    className="flex items-stretch border-b border-line last:border-b-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onInsert(module.markdown);
                      }}
                      className="min-w-0 flex-1 px-3 py-2 text-left transition hover:bg-card focus:bg-card focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                    >
                      <span className="block truncate text-xs font-medium text-foreground">
                        {module.name}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10px] text-muted">
                        {module.markdown.replace(/\s+/g, " ")}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(module)}
                      aria-label={`删除模块 ${module.name}`}
                      title="删除模块"
                      className="inline-flex w-8 shrink-0 items-center justify-center text-muted transition hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-5 text-center text-[11px] text-muted">
                {modules.length ? "没有匹配的模块。" : "还没有模块，先选中一段正文保存。"}
              </p>
            )}
          </div>

          <p className="border-t border-line px-3 py-2 text-[10px] leading-4 text-muted">
            只保存在这台浏览器；插入会替换当前选区，并进入撤销记录。
          </p>
        </div>
      ) : null}
    </div>
  );
}
