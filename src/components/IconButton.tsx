import type { ButtonHTMLAttributes, Ref } from "react";

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "title"> & {
  ref?: Ref<HTMLButtonElement>;
  /** 无障碍名称，也是 title 的兜底文案。 */
  label: string;
  /** 悬停提示；默认和 label 一致。 */
  hint?: string;
  variant?: "outline" | "ghost" | "solid";
  size?: "sm" | "md";
  /** 切换类按钮的选中态；只负责样式，aria-pressed 由调用方传。 */
  active?: boolean;
  tone?: "default" | "danger";
};

/**
 * 工作台工具栏的统一图标按钮。
 *
 * 图标按钮必须始终带 `aria-label`，否则读屏和自动化都只能看到一张图。
 * `title` 作为鼠标用户的补充提示；触屏用户依赖图标本身的通用语义。
 */
export function IconButton({
  label,
  hint,
  variant = "outline",
  size = "md",
  active = false,
  tone = "default",
  className = "",
  children,
  ...props
}: IconButtonProps) {
  const sizeClass = size === "sm" ? "h-8 w-8" : "h-9 w-9";
  const toneClass = active
    ? tone === "danger"
      ? "border-red-300 bg-red-50 text-red-700"
      : "border-rule bg-foreground text-background hover:border-rule hover:text-background"
    : tone === "danger"
      ? "border-line text-muted hover:border-red-300 hover:text-red-600"
      : variant === "ghost"
        ? "border-transparent text-ink-soft hover:border-line hover:text-foreground"
        : variant === "solid"
          ? "border-rule bg-foreground text-background hover:bg-accent-strong"
          : "border-line text-ink-soft hover:border-rule hover:text-foreground";

  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      title={hint ?? label}
      className={`inline-flex shrink-0 items-center justify-center border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 ${sizeClass} ${toneClass} ${className}`}
    >
      {children}
    </button>
  );
}
