"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "画廊", index: "01" },
  { href: "/studio", label: "排版", index: "02" },
  { href: "/admin", label: "管理", index: "03" },
];

export function SiteNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="主导航" className="flex items-stretch">
      {LINKS.map((link, position) => {
        const active =
          link.href === "/"
            ? pathname === "/" || pathname.startsWith("/themes")
            : link.href === "/admin"
              ? pathname.startsWith("/admin")
              : pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            aria-label={`${link.label}页`}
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
                active ? "bg-accent" : "bg-transparent group-hover:bg-line-strong"
              }`}
            />
          </Link>
        );
      })}
    </nav>
  );
}
