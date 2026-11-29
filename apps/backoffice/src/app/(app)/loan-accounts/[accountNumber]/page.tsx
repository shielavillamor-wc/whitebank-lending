import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/status";
import { Badge, SimulatedTag } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api } from "@/lib/api";
import { months, peso } from "@/lib/format";
import type { LoanAccount } from "@/lib/types";

export default function LoanAccountPage({ params }: PageProps<"/loan-accounts/[accountNumber]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account params={params} />
    </Suspense>
  );
}

/** Account, schedule and totals as returned by the API; the UI sums nothing (design D8). */
async function Account({ params }: { params: PageProps<"/loan-accounts/[accountNumber]">["params"] }) {
  const { accountNumber } = await params;
  const res = await api<LoanAccount>(`/loan-accounts/${encodeURIComponent(accountNumber)}`);
  if (!res.ok) {
    if (res.status === 404 || res.status === 400) notFound();
    throw new Error(res.problem.detail);
  }
  const a = res.data;
  return (
    <>
      <PageHeader title={a.accountNumber} description={`${a.borrowerName} · ${a.reference}`}>
        <div className="flex items-center gap-2">
          <SimulatedTag provider={a.provider} />
          {a.reconciled ? <Badge tone="ok" data-testid="reconciled">Reconciled</Badge> : <Badge tone="bad">Not reconciled</Badge>}
        </div>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card>
          <CardTitle>Terms</CardTitle>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt>Principal</dt><dd className="font-mono">{peso(a.principalCentavos)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Interest ({a.monthlyRatePct}%/mo add-on)</dt><dd className="font-mono">{peso(a.interestCentavos)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Total repayable</dt><dd className="font-mono">{peso(a.totalRepayableCentavos)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Term</dt><dd>{months(a.tenorMonths)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Disbursed</dt><dd className="font-mono">{a.disbursementDate}</dd></div>
            <div className="flex justify-between gap-3"><dt>First due · maturity</dt><dd className="font-mono">{a.firstDueDate} · {a.maturityDate}</dd></div>
            <div className="flex justify-between gap-3"><dt>Paid to</dt><dd>{a.disbursementAccount ?? "—"}</dd></div>
          </dl>
        </Card>
        <Card>
          <CardTitle>Repayment schedule</CardTitle>
          <Table data-testid="schedule">
            <thead>
              <tr><Th>#</Th><Th>Due</Th><Th className="text-right">Principal</Th><Th className="text-right">Interest</Th><Th className="text-right">Instalment</Th></tr>
            </thead>
            <tbody>
              {a.instalments.map((r) => (
                <tr key={r.number} data-testid="instalment">
                  <Td>{r.number}</Td>
                  <Td className="font-mono">{r.dueDate}</Td>
                  <Td className="text-right font-mono">{peso(r.principalCentavos)}</Td>
                  <Td className="text-right font-mono">{peso(r.interestCentavos)}</Td>
                  <Td className="text-right font-mono">{peso(r.totalCentavos)}</Td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold" data-testid="totals">
                <Td colSpan={2}>Total</Td>
                <Td className="text-right font-mono">{peso(a.totals.principalCentavos)}</Td>
                <Td className="text-right font-mono">{peso(a.totals.interestCentavos)}</Td>
                <Td className="text-right font-mono">{peso(a.totals.totalCentavos)}</Td>
              </tr>
            </tfoot>
          </Table>
        </Card>
      </div>
    </>
  );
}
