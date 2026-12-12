"use client";

import { useState } from "react";
import { copyRichHtml } from "@/lib/clipboard";
import { CheckIcon } from "@/components/icons";

const labels = {
  idle: "复制到公众号",
  done: "已复制，去公众号粘贴",
  list: "已复制，列表已转为段落",
  error: "复制失败，点此重试",
};

export function ClipboardButton({
  html,
  disabled = false,
  compact = false,
  className = "",
}: {
  html: string;
  disabled?: boolean;
  /** 顶栏用的紧凑尺寸；移动端主按钮仍用默认尺寸。 */
  compact?: boolean;
  className?: string;
}) {
  const [state, setState] = useState<keyof typeof labels>("idle");
  const copied = state === "done" || state === "list";

  async function copy() {
    const ok = await copyRichHtml(html);
    const successState = /<(?:ul|ol)\b/i.test(html) ? "list" : "done";
    setState(ok ? successState : "error");
    setTimeout(() => setState("idle"), 2200);
  }

  return (
    <button
      type="button"
      onClick={copy}
      disabled={disabled || !html}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 border font-medium transition disabled:opacity-50 ${
        compact ? "h-9 px-3 text-xs" : "h-11 px-5 text-sm"
      } ${
        copied
          ? "border-[#3f8f6f] bg-[#eef6f1] text-[#23624f]"
          : "border-rule bg-foreground text-background hover:bg-accent-strong"
      } ${className}`}
    >
      {copied ? <CheckIcon className="h-4 w-4" /> : null}
      {labels[state]}
    </button>
  );
}
