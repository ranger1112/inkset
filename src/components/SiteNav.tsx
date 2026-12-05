"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { PublicUser } from "@/lib/auth/session";

const LINKS = [
  { href: "/", label: "画廊", index: "01" },
  { href: "/studio", label: "排版", index: "02" },
  { href: "/account", label: "账号", index: "03" },
  { href: "/admin", label: "管理", index: "04" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/themes");
  if (href === "/account") return pathname === "/account" || pathname === "/login";
  if (href === "/admin") return pathname.startsWith("/admin");
  return pathname === href;
}

export function SiteNav() {
  const pathname = usePathname();
  // 登录态在客户端读取，避免在根布局里读 cookie 把全站变成动态渲染
  const [user, setUser] = useState<PublicUser | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/auth/session")
      .then((response) => response.json())
      .then((data: { user: PublicUser | null }) => {
        if (!cancelled) setUser(data.user ?? null);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return (
    <nav aria-label="主导航" className="flex items-stretch">
      {LINKS.map((link, position) => {
        const active = isActive(pathname, link.href);
        // 「账号」位置始终显示固定标签，避免用户名把导航撑变形
        const isAccount = link.href === "/account";

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            aria-label={
              isAccount && user ? `${user.name}的账号页` : `${link.label}页`
            }
            title={isAccount && user ? user.name : undefined}
            className={`group flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-4 ${
              position > 0 ? "border-l border-line" : ""
            } ${active ? "text-foreground" : "text-muted hover:text-foreground"}`}
          >
            <span className="eyebrow hidden !text-[10px] !tracking-[0.2em] sm:inline">
              {link.index}
            </span>
            <span className="text-sm font-medium">{link.label}</span>
            <span
              className={`hidden h-1 w-1 rounded-full transition sm:block ${
                isAccount && user
                  ? active
                    ? "bg-accent"
                    : "bg-accent/60"
                  : active
                    ? "bg-accent"
                    : "bg-transparent group-hover:bg-line-strong"
              }`}
            />
          </Link>
        );
      })}
    </nav>
  );
}
