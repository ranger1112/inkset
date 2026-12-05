import type { ReactNode } from "react";

/** 认证页统一外壳：与 /admin 登录卡一致的纸媒样式 */
export function AuthCard({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-5 py-20">
      <div className="border border-rule bg-card p-8 shadow-lift">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display mt-3 text-3xl font-bold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-3 text-sm leading-6 text-ink-soft">{description}</p>
        ) : null}
        {children}
        {footer ? (
          <div className="mt-5 border-t border-line pt-4 text-xs leading-5 text-muted">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink-soft">{label}</span>
        {hint ? <span className="text-[10px] text-muted/80">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export const inputClass =
  "h-11 w-full border border-rule bg-background px-4 text-sm outline-none transition focus:border-accent";

// 不靠 disabled 控制可用性：浏览器原生 required 会拦住空表单，
// 按钮保持深色就不会在截图里看起来像坏掉
export const primaryButtonClass =
  "h-11 w-full border border-rule bg-foreground text-sm font-medium text-background transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-70";

export const secondaryLinkClass =
  "inline-flex min-h-11 items-center text-accent underline decoration-1 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {children}
    </p>
  );
}

export function NoticeBox({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="mt-4 border border-[#bcded0] bg-[#eef6f1] px-4 py-3 text-sm text-[#23624f]"
    >
      {children}
    </p>
  );
}
