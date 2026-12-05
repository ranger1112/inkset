"use client";

import { useState } from "react";
import { copyRichHtml } from "@/lib/clipboard";
import { CheckIcon } from "@/components/icons";

export function ClipboardButton({
  html,
  disabled = false,
}: {
  html: string;
  disabled?: boolean;
}) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");

  async function copy() {
    const ok = await copyRichHtml(html);
    setState(ok ? "done" : "error");
    setTimeout(() => setState("idle"), 2200);
  }

  const label =
    state === "done" ? "已复制，去公众号粘贴" : state === "error" ? "复制失败，请手动选择" : "复制到公众号";

  return (
    <button
      type="button"
      onClick={copy}
      disabled={disabled || !html}
      className={`inline-flex h-11 items-center justify-center gap-2 border px-5 text-sm font-medium transition disabled:opacity-50 ${
        state === "done"
          ? "border-[#3f8f6f] bg-[#eef6f1] text-[#23624f]"
          : "border-rule bg-foreground text-background hover:bg-accent-strong"
      }`}
    >
      {state === "done" ? <CheckIcon className="h-4 w-4" /> : null}
      {label}
    </button>
  );
}
