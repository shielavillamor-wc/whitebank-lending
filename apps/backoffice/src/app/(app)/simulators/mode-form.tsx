"use client";

import { useActionState } from "react";
import { setSimulatorMode, type ActionResult } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";

export function ModeForm({ service, mode, modes }: { service: string; mode: string; modes: string[] }) {
  const [state, run, pending] = useActionState<ActionResult, FormData>(setSimulatorMode.bind(null, service), null);
  return (
    <form action={run} className="flex flex-wrap items-center gap-2">
      <Select name="mode" defaultValue={mode} aria-label={`${service} mode`} className="w-auto" key={mode}>
        {modes.map((m) => <option key={m} value={m}>{m}</option>)}
      </Select>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>Set</Button>
      <span className="font-mono text-xs font-semibold" data-testid="mode">{mode}</span>
      {state && !state.ok && <span role="alert" className="text-xs text-red-700">{state.detail}</span>}
    </form>
  );
}
