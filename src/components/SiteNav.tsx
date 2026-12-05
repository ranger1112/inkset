"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "画廊" },
  { href: "/admin", label: "管理" },
];

export function SiteNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="主导航" className="flex items-center gap-1">
      {LINKS.map((link) => {
        const active =
          link.href === "/"
            ? pathname === "/" || pathname.startsWith("/themes")
            : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-3.5 py-1.5 text-sm transition ${
              active
                ? "bg-accent-soft font-medium text-accent-strong"
                : "text-ink-soft hover:bg-card hover:text-foreground"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
