import Link from "next/link";
import { GradeBadge, ReasonCodes, StatusPill } from "@/components/status";
import { Table, Td, Th } from "@/components/ui/table";
import { months, peso } from "@/lib/format";
import type { Application } from "@/lib/types";

export function ApplicationTable({ rows, empty }: { rows: Application[]; empty: string }) {
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <Table>
      <thead>
        <tr>
          <Th>Reference</Th>
          <Th>Applicant</Th>
          <Th>Amount / tenor</Th>
          <Th>Status</Th>
          <Th>Grade</Th>
          <Th>Reasons</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id} className="hover:bg-slate-050" data-testid="case-row">
            <Td>
              <Link href={`/applications/${a.id}`} className="font-mono font-semibold text-blue-700 hover:underline">
                {a.reference}
              </Link>
            </Td>
            <Td className="font-medium">{a.applicant.fullName}</Td>
            <Td className="font-mono">
              {peso(a.amountCentavos)} / {months(a.tenorMonths)}
            </Td>
            <Td>
              <StatusPill status={a.status} />
            </Td>
            <Td>
              <GradeBadge grade={a.decision?.grade} />
            </Td>
            <Td>
              <ReasonCodes codes={a.decision?.reasonCodes ?? []} />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
