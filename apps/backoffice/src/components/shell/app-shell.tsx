import type { ReactNode } from "react";
import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { getMe } from "@/lib/api";
import { isReadOnly, navFor, ROLE_LABEL } from "@/lib/roles";
import { MobileNav } from "./mobile-nav";
import { NavLinks } from "./nav-links";

export const READ_ONLY_BANNER = "Read-only access – Compliance can open every screen but cannot change anything.";

/** Staff shell: dark sidebar, top bar with the user, SIMULATED notice, compliance banner. */
export async function AppShell({ children }: { children: ReactNode }) {
  const me = await getMe();
  const items = navFor(me.role);
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-[250px] shrink-0 flex-col bg-ink-800 p-4 min-[860px]:flex">
        <div className="mb-8 px-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold-500">Lending Ops</p>
          <p className="text-base font-bold text-white">WhiteBank Lending</p>
        </div>
        <NavLinks items={items} />
        <p className="mt-auto px-3 text-[11px] leading-snug text-white/50">
          Synthetic data only. Credit bureau, AML, statement analysis, e-signature, core banking and payouts are SIMULATED.
        </p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-lavender bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <MobileNav items={items} />
            <span className="rounded-full bg-lavender px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-ink-800">
              SIMULATED SERVICES
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right leading-tight">
              <p className="text-sm font-semibold text-ink-900" data-testid="me-name">{me.displayName}</p>
              <p className="text-xs text-slate-500" data-testid="me-role">{ROLE_LABEL[me.role]}</p>
            </div>
            <form action={signOut}>
              <Button type="submit" variant="secondary" size="sm">Sign out</Button>
            </form>
          </div>
        </header>
        {isReadOnly(me.role) && (
          <div role="status" className="border-b border-gold-500 bg-gold-050 px-4 py-2 text-sm font-medium text-gold-700 sm:px-6">
            {READ_ONLY_BANNER}
          </div>
        )}
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
