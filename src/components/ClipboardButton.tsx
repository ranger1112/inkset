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
}: {
  html: string;
  disabled?: boolean;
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
      className={`inline-flex h-11 items-center justify-center gap-2 border px-5 text-sm font-medium transition disabled:opacity-50 ${
        copied
          ? "border-[#3f8f6f] bg-[#eef6f1] text-[#23624f]"
          : "border-rule bg-foreground text-background hover:bg-accent-strong"
      }`}
    >
      {copied ? <CheckIcon className="h-4 w-4" /> : null}
      {labels[state]}
    </button>
  );
}
