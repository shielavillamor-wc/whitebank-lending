"use client";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Shown when a page read fails (for example the API is unreachable); never a bare crash page. */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg space-y-4 py-10">
      <h1 className="text-xl font-bold">This page could not be loaded</h1>
      <Alert tone="error">The lending API did not answer as expected, or it is not reachable right now. Nothing was changed.</Alert>
      <Button onClick={() => reset()}>Try again</Button>
    </div>
  );
}
