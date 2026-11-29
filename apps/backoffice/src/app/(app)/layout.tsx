import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { PageSkeleton } from "@/components/ui/skeleton";

/** Every signed-in page. The session is read inside Suspense (Cache Components, design D2). */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="p-6"><PageSkeleton /></div>}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
