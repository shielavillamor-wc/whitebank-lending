"use client";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Root error boundary: wraps the signed-in layout, so an unreachable API while loading the shell
 * (the first read on every page) shows this instead of a bare crash page.
 */
export default function RootError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-050 px-4">
      <div className="w-full max-w-lg space-y-4">
        <h1 className="text-xl font-bold">This page could not be loaded</h1>
        <Alert tone="error">The lending API did not answer as expected, or it is not reachable right now. Nothing was changed.</Alert>
        <div className="flex gap-2">
          <Button onClick={() => reset()}>Try again</Button>
          <a href="/login" className="inline-flex h-10 items-center rounded-[var(--radius-button)] border border-lavender bg-white px-4 text-sm font-semibold text-ink-800">
            Sign in again
          </a>
        </div>
      </div>
    </main>
  );
}
