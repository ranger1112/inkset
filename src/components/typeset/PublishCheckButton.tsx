"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ListChecksIcon, XIcon } from "@/components/icons";
import { inspectPublishHtml, type PublishIssue } from "@/lib/publish-check";

function subscribeNoop() {
  return () => {};
}

function useMounted() {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}

/**
 * 发布前检查是复制动作旁边的“展开说明”，不是阻断式弹窗。
 * 检查结果和复制使用同一份 HTML，但不会给 HTML 加任何定位标记。
 */
export function PublishCheckButton({
  html,
  onLocate,
}: {
  html: string;
  onLocate: (issue: PublishIssue) => void;
}) {
  const mounted = useMounted();
  const issues = useMemo(
    () => (mounted && typeof document !== "undefined" ? inspectPublishHtml(html) : []),
    [html, mounted],
  );
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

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

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`检查排版，${issues.length} 项提示`}
        title="检查公众号发布前的排版风险"
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 border px-2 text-[11px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          open
            ? "border-rule bg-foreground text-background"
            : "border-line text-ink-soft hover:border-rule hover:text-foreground"
        }`}
      >
        <ListChecksIcon className="h-4 w-4" />
        <span>检查</span>
        {issues.length ? (
          <span
            className={`min-w-4 px-1 text-center font-mono text-[9px] leading-4 ${
              open ? "bg-background text-foreground" : "bg-accent text-background"
            }`}
          >
            {issues.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="发布前检查"
          tabIndex={-1}
          className="absolute right-0 top-full z-50 mt-1 w-[min(20rem,calc(100vw-2rem))] border border-line bg-background shadow-lift focus:outline-none"
        >
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div>
              <p className="text-xs font-medium text-foreground">发布前检查</p>
              <p className="mt-0.5 text-[10px] text-muted">
                {issues.length ? `${issues.length} 项需要留意` : "没有发现明显风险"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭发布前检查"
              className="inline-flex h-7 w-7 items-center justify-center text-muted transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          {issues.length ? (
            <ul className="max-h-72 overflow-y-auto">
              {issues.map((issue) => (
                <li key={issue.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    data-publish-issue={issue.kind}
                    onClick={() => {
                      setOpen(false);
                      onLocate(issue);
                    }}
                    className="flex w-full items-start gap-2 px-3 py-2.5 text-left transition hover:bg-card focus:bg-card focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                  >
                    <span
                      aria-hidden
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        issue.level === "warning" ? "bg-accent" : "bg-line-strong"
                      }`}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
                        {issue.title}
                        <span className="shrink-0 text-[10px] font-normal text-accent">
                          定位
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-4 text-muted">
                        {issue.detail}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-5 text-center text-xs leading-5 text-muted">
              未发现明显的公众号排版风险。仍建议在公众号后台粘贴确认一次。
            </p>
          )}

          <p className="border-t border-line px-3 py-2 text-[10px] leading-4 text-muted">
            检查只提示风险，不会修改或阻断一键复制。
          </p>
        </div>
      ) : null}
    </div>
  );
}
