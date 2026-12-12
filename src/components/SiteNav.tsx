"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { UserIcon } from "@/components/icons";
import type { PublicUser } from "@/lib/auth/session";

/**
 * 头部导航只保留一个入口：
 * - 未登录 → 登录图标，跳 /login
 * - 已登录 → 姓名首字头像，跳 /account
 *
 * 登录态**只在挂载时拉一次**，之后靠 `inkset:auth-changed` 事件更新。
 * 早期版本把 pathname 放进依赖里，每次路由变化都会重新请求
 * /api/auth/session，头部图标因此会闪一下——看起来就像整页在刷新。
 *
 * 登录 / 退出 / 改资料后，对应页面会 dispatch 这个事件，头部就地
 * 更新，不需要刷新页面。
 */
export const AUTH_CHANGED_EVENT = "inkset:auth-changed";

export function SiteNav({
  loginHref = "/login",
  onLoginClick,
}: {
  /** 登录后回到哪里；排版页用它带上当前文章。 */
  loginHref?: string;
  /** 返回 false 时阻止跳转（例如正文交接失败或自行接管导航）。 */
  onLoginClick?: (event: React.MouseEvent<HTMLAnchorElement>) => boolean;
} = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        const response = await fetch("/api/auth/session", {
          credentials: "same-origin",
        });
        const data = (await response.json()) as { user: PublicUser | null };
        if (!cancelled) {
          setUser(data.user ?? null);
          setLoaded(true);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setLoaded(true);
        }
      }
    }

    loadSession();

    // 其它页面改登录态时广播这个事件，这里只重新拉一次会话
    const onChange = () => loadSession();
    window.addEventListener(AUTH_CHANGED_EVENT, onChange);

    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED_EVENT, onChange);
    };
  }, []);

  // 账号相关页面高亮：深底实心块表示「你正在账号区」。
  //
  // 注意：这只是一个颜色变化，几何尺寸必须和普通态完全一致
  // （都是 h-11 w-11 + 同样的 border）。早期页面横跳的根因是
  // 滚动条槽位，已由 globals.css 的 scrollbar-gutter: stable 修掉，
  // 跟这里的配色无关。
  const isAccountArea =
    pathname === "/account" ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/favorites";

  const baseClass =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const stateClass = isAccountArea
    ? "border-rule bg-foreground text-background"
    : "border-line text-ink-soft hover:border-rule hover:text-foreground";

  if (!loaded) {
    // 占位：尺寸固定，避免加载完成后布局跳动
    return <span aria-hidden className="h-11 w-11" />;
  }

  if (!user) {
    return (
      <Link
        href={loginHref}
        onClick={(event) => {
          if (onLoginClick && onLoginClick(event) === false) {
            event.preventDefault();
            return;
          }
          // 注册 / 找回等页面由站头自己跳转时，要把地址里的 next 一起带到登录页。
          if (loginHref === "/login") {
            const next = new URL(window.location.href).searchParams.get("next");
            if (next) {
              event.preventDefault();
              router.push(`/login?next=${encodeURIComponent(next)}`);
            }
          }
        }}
        aria-label="登录"
        title="登录"
        className={`${baseClass} ${stateClass}`}
      >
        <UserIcon className="h-5 w-5" />
      </Link>
    );
  }

  const initial = (user.name.trim()[0] ?? "?").toUpperCase();

  return (
    <Link
      href="/account"
      aria-label={`${user.name}的账号`}
      title={user.name}
      className={`${baseClass} ${stateClass}`}
    >
      {user.avatar ? (
        // 头像上传还没做，先把分支留好
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.avatar} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="display text-base font-bold leading-none">{initial}</span>
      )}
    </Link>
  );
}

/** 登录态变化时调用，头部图标就地更新，无需刷新页面 */
export function notifyAuthChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}
