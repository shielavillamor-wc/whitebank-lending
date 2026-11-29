import { Suspense } from "react";
import { PageHeader } from "@/components/status";
import { Card } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { apiRead, getMe } from "@/lib/api";
import { canChangeSimulators } from "@/lib/roles";
import type { Simulator } from "@/lib/types";
import { ModeForm } from "./mode-form";

/** Modes each service supports (mirrors the API's allowedModes; the API validates). */
const MODES: Record<string, string[]> = {
  "core-banking": ["NORMAL", "OUTAGE", "TIMEOUT", "TIMEOUT_AFTER_CREATE"],
};
const DEFAULT_MODES = ["NORMAL", "OUTAGE", "TIMEOUT"];

export default function SimulatorsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Simulators />
    </Suspense>
  );
}

async function Simulators() {
  const [me, sims] = await Promise.all([getMe(), apiRead<Simulator[]>("/simulators")]);
  const canChange = canChangeSimulators(me.role);
  return (
    <>
      <PageHeader
        title="Simulators"
        description="Demo only. Every external service is SIMULATED; switch one to a failure mode to show how the system fails safe."
      />
      <Card>
        <Table>
          <thead>
            <tr><Th>Service</Th><Th>Provider</Th><Th>Mode</Th></tr>
          </thead>
          <tbody>
            {sims.map((s) => (
              <tr key={s.service} data-testid={`sim-${s.service}`}>
                <Td className="font-mono">{s.service}</Td>
                <Td>{s.provider} <span className="text-xs text-slate-500">(SIMULATED)</span></Td>
                <Td>
                  {canChange ? (
                    <ModeForm service={s.service} mode={s.mode} modes={MODES[s.service] ?? DEFAULT_MODES} />
                  ) : (
                    <span className="font-mono font-semibold" data-testid="mode">{s.mode}</span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
