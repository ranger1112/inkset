"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { UserIcon } from "@/components/icons";
import type { PublicUser } from "@/lib/auth/session";

/**
 * 头部导航只保留一个入口：
 * - 未登录 → 登录图标，跳 /login
 * - 已登录 → 姓名首字头像，跳 /account
 *
 * 画廊、排版、管理都不再出现在导航里：
 * - 画廊 = 品牌 logo（layout.tsx 里）
 * - 排版 = 主题详情页的「使用排版」按钮
 * - 管理 = 直接访问 /admin
 */
export function SiteNav() {
  const pathname = usePathname();
  // 登录态在客户端读取，避免在根布局里读 cookie 把全站变成动态渲染
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/auth/session")
      .then((response) => response.json())
      .then((data: { user: PublicUser | null }) => {
        if (!cancelled) {
          setUser(data.user ?? null);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
          setLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const isAccountArea =
    pathname === "/account" || pathname === "/login" || pathname === "/register";

  const baseClass =
    "inline-flex h-11 w-11 items-center justify-center border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const stateClass = isAccountArea
    ? "border-rule bg-foreground text-background"
    : "border-line text-ink-soft hover:border-rule hover:text-foreground";

  if (!loaded) {
    // 占位：尺寸固定，避免加载完成后布局跳动
    return <span aria-hidden className="h-11 w-11" />;
  }

  if (!user) {
    return (
      <Link href="/login" aria-label="登录" className={`${baseClass} ${stateClass}`}>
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
        <img
          src={user.avatar}
          alt=""
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="display text-base font-bold leading-none">{initial}</span>
      )}
    </Link>
  );
}
