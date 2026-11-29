"use client";

import { useState, useTransition } from "react";
import { replayDecision, type ActionResult } from "@/app/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { Replay } from "@/lib/types";

export function ReplayButton({ decisionRecordId }: { decisionRecordId: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult<Replay>>(null);
  return (
    <div className="mt-4 space-y-2">
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(async () => setResult(await replayDecision(decisionRecordId)))}>
        {pending ? "Replaying…" : "Replay decision"}
      </Button>
      {result?.ok === true &&
        (result.data.matches ? (
          <Alert tone="ok">Replay matches the stored decision ({result.data.replayed.outcome}, score {result.data.replayed.score ?? "—"}).</Alert>
        ) : (
          <Alert tone="error">Replay does not match: stored {result.data.stored.outcome}, replayed {result.data.replayed.outcome}.</Alert>
        ))}
      {result?.ok === false && <Alert tone="error">{result.detail}</Alert>}
    </div>
  );
}
