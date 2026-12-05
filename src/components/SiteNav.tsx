"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "画廊", index: "01" },
  { href: "/admin", label: "管理", index: "02" },
];

export function SiteNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="主导航" className="flex items-stretch">
      {LINKS.map((link, position) => {
        const active =
          link.href === "/"
            ? pathname === "/" || pathname.startsWith("/themes")
            : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`group flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2 transition sm:px-4 ${
              position > 0 ? "border-l border-line" : ""
            } ${active ? "text-foreground" : "text-muted hover:text-foreground"}`}
          >
            <span className="eyebrow hidden !text-[9px] !tracking-[0.2em] sm:inline">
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
