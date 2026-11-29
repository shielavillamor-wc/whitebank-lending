"use client";

import { Menu, X } from "lucide-react";
import { useState } from "react";
import type { NavItem } from "@/lib/roles";
import { NavLinks } from "./nav-links";

/** Below 860 px the sidebar becomes this drawer (design D9). */
export function MobileNav({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-[860px]:hidden">
      <button
        type="button"
        aria-label="Open menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="rounded-[10px] p-2 text-ink-800 hover:bg-slate-050"
      >
        <Menu className="size-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <div aria-hidden="true" className="absolute inset-0 bg-ink-900/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 bg-ink-800 p-4">
            <div className="mb-6 flex items-center justify-between">
              <span className="text-sm font-bold text-white">WhiteBank Lending</span>
              <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="text-white/80">
                <X className="size-5" />
              </button>
            </div>
            <NavLinks items={items} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
