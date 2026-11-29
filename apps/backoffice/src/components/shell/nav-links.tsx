"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/lib/roles";
import { cn } from "@/lib/cn";

export function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const path = usePathname();
  const active = (href: string) =>
    href === "/applications" ? path === "/applications" || (path.startsWith("/applications/") && !path.startsWith("/applications/new")) : path.startsWith(href);
  return (
    <nav aria-label="Main" className="space-y-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          aria-current={active(item.href) ? "page" : undefined}
          className={cn(
            "block rounded-[10px] px-3 py-2 text-sm font-medium text-white/75 hover:bg-white/10 hover:text-white",
            active(item.href) && "bg-white/12 text-white",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
