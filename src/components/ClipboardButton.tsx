"use client";

import { useState } from "react";
import { copyRichHtml } from "@/lib/clipboard";
import { CheckIcon } from "@/components/icons";

const labels = {
  idle: "复制到公众号",
  done: "已复制，去公众号粘贴",
  converted: "已复制",
  error: "复制失败，点此重试",
};

export function ClipboardButton({
  html,
  disabled = false,
  compact = false,
  className = "",
  label,
}: {
  html: string;
  disabled?: boolean;
  /** 顶栏用的紧凑尺寸；移动端主按钮仍用默认尺寸。 */
  compact?: boolean;
  className?: string;
  /** 空闲态文案；长文末尾用「复制全文」和顶栏区分。 */
  label?: string;
}) {
  const [state, setState] = useState<keyof typeof labels>("idle");
  const [conversion, setConversion] = useState("");
  const copied = state === "done" || state === "converted";

  async function copy() {
    const ok = await copyRichHtml(html);
    if (!ok) {
      setState("error");
    } else {
      // 公众号不支持的结构会在复制时被转换，明确告诉用户改了哪些。
      const notes: string[] = [];
      if (/<(?:ul|ol)\b/i.test(html)) notes.push("列表转段落");
      if (/<table\b/i.test(html)) notes.push("表格内联");
      setConversion(notes.join("，"));
      setState(notes.length ? "converted" : "done");
    }
    setTimeout(() => setState("idle"), 2200);
  }

  const text =
    state === "converted"
      ? `已复制 · ${conversion}`
      : state === "idle" && label
        ? label
        : labels[state];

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
      {text}
    </button>
  );
}
