import Link from "next/link";
import { GradeBadge, ReasonCodes, StatusPill } from "@/components/status";
import { Badge, SimulatedTag } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { dateTime, months, pct, peso, ratioPct } from "@/lib/format";
import type { ActivityEntry, Application, Booking, Decision, Offer, Review, ReviewCodes } from "@/lib/types";

const STAGES = ["Captured", "Decided", "Review", "Approval", "Signed", "Booking", "Disbursed"] as const;
const STAGE_OF: Record<string, number> = {
  SUBMITTED: 0, DECLINED: 1, REFERRED: 2, INFO_REQUESTED: 2, PENDING_APPROVAL: 3, APPROVED: 3,
  DOCUMENTS_SIGNED: 4, BOOKING_PENDING_CHECK: 5, BOOKING_FAILED: 5, BOOKED: 5, DISBURSED: 6,
};

export function CaseHeader({ app }: { app: Application }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-mono text-xs font-semibold text-slate-500" data-testid="reference">{app.reference}</p>
        <h1 className="text-2xl font-bold text-ink-900">{app.applicant.fullName}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Personal loan · <span className="font-mono">{peso(app.amountCentavos)}</span> over {months(app.tenorMonths)} · product {app.productCode}{" "}
          {app.productConfigVersion} · captured by {app.createdBy.displayName}, {dateTime(app.createdAt)}
        </p>
      </div>
      <StatusPill status={app.status} />
    </div>
  );
}

export function StageBar({ status }: { status: string }) {
  const at = STAGE_OF[status] ?? 0;
  const stopped = status === "DECLINED" || status === "BOOKING_FAILED";
  return (
    <ol className="mb-4 flex flex-wrap gap-1" aria-label="Stage">
      {STAGES.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? "step" : undefined}
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold",
            i < at && "bg-green-050 text-green-700",
            i === at && (stopped ? "bg-red-050 text-red-700" : "bg-ink-800 text-white"),
            i > at && "bg-white text-slate-500",
          )}
        >
          {i === at && status === "DECLINED" ? "Declined" : i === at && status === "BOOKING_FAILED" ? "Booking failed" : s}
        </li>
      ))}
    </ol>
  );
}

export function OutcomeBanner({ app }: { app: Application }) {
  const d = app.decision;
  if (!d) return <Banner tone="info">Not decided yet. The automated decision runs right after capture.</Banner>;
  const reasons = d.reasonCodes.map((r) => r.staffText).join(" · ");
  if (d.outcome === "APPROVE") return <Banner tone="ok">Auto-approved. Score {d.score} ({d.grade}) in the approve band, all policy rules passed.</Banner>;
  if (d.outcome === "DECLINE") return <Banner tone="bad">Auto-declined. {reasons}. The borrower sees a plain-language decline without scores.</Banner>;
  return <Banner tone="warn">Referred to human review. {reasons}.</Banner>;
}

function Banner({ tone, children }: { tone: "ok" | "warn" | "bad" | "info"; children: React.ReactNode }) {
  const cls = { ok: "border-green-700 bg-green-050 text-green-700", warn: "border-gold-500 bg-gold-050 text-gold-700", bad: "border-red-500 bg-red-050 text-red-700", info: "border-blue-700 bg-blue-050 text-blue-700" }[tone];
  return <div className={cn("mb-4 rounded-[10px] border-l-4 px-4 py-3 text-sm font-medium", cls)} data-testid="outcome-banner">{children}</div>;
}

const RULE_LABEL: Record<string, string> = {
  age: "Applicant age 21–65",
  sanctions: "No sanctions or watchlist match",
  "existing-default": "No existing default",
  "bureau-file": "Bureau file sufficient",
  "dti-after-loan": "Debt-to-income at or below 40% after the loan",
  "income-mismatch": "Declared vs verified income within 15%",
  "auto-approval-limit": "Amount within auto-approval limit",
};
const MARK = { PASS: ["✓", "text-green-700"], FAIL: ["✕", "text-red-700"], WARN: ["!", "text-gold-700"] } as const;

export function DecisionRecord({ decision, replay }: { decision: Decision; replay?: React.ReactNode }) {
  const scorePos = decision.score === null ? null : Math.min(100, Math.max(0, ((decision.score - 450) / 370) * 100));
  return (
    <Card data-testid="decision-record">
      <CardTitle>Decision record</CardTitle>
      <div className="flex flex-wrap items-center gap-4">
        <div>
          <p className="text-xs uppercase text-slate-500">Score</p>
          <p className="font-mono text-3xl font-bold" data-testid="score">{decision.score ?? "Not scored"}</p>
        </div>
        <GradeBadge grade={decision.grade} />
        <div className="text-sm">
          <p>Outcome <strong>{decision.outcome}</strong> · PD <strong data-testid="pd">{pct(decision.pd)}</strong></p>
          <p className="text-slate-600">
            Rule set <span className="font-mono">{decision.ruleSetVersion}</span> · <span className="font-mono">{decision.scorecardVersion}</span> · decided {dateTime(decision.decidedAt)}
          </p>
        </div>
      </div>
      {scorePos !== null && (
        <div className="mt-3" aria-hidden>
          <div className="relative h-2 rounded-full bg-gradient-to-r from-red-500 via-gold-500 to-green-700">
            <span className="absolute -top-1 h-4 w-1 rounded bg-ink-900" style={{ left: `${scorePos}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-slate-500">450 · decline below 600 · refer 600–699 · approve 700+ · 820</p>
        </div>
      )}
      <ul className="mt-4 space-y-1 text-sm" aria-label="Policy rule results">
        {decision.ruleResults.map((r) => (
          <li key={r.rule} className="flex justify-between gap-3" data-testid="rule-result" data-result={r.result}>
            <span><span className={cn("mr-2 font-bold", MARK[r.result][1])}>{MARK[r.result][0]}</span>{RULE_LABEL[r.rule] ?? r.rule}</span>
            <span className="font-mono text-slate-600">{r.value}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <p className="mb-1 text-xs uppercase text-slate-500">Reason codes</p>
        <ReasonCodes codes={decision.reasonCodes} showText />
      </div>
      {decision.metrics.dtiAfterLoan && (
        <p className="mt-3 text-sm text-slate-600">
          Debt-to-income existing {ratioPct(decision.metrics.dtiExisting)}, after the loan {ratioPct(decision.metrics.dtiAfterLoan)}
          {decision.metrics.incomeMismatch && <> · income mismatch {ratioPct(decision.metrics.incomeMismatch)}</>}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span>Credit bureau</span>
        <SimulatedTag provider={decision.inputs.bureau.provider} />
        {!decision.inputs.bureau.available && <Badge tone="bad">unavailable ({decision.inputs.bureau.reason})</Badge>}
        <span className="ml-2">AML screening</span>
        <SimulatedTag provider={decision.inputs.aml.provider} />
        {!decision.inputs.aml.available && <Badge tone="bad">unavailable ({decision.inputs.aml.reason})</Badge>}
      </div>
      {replay}
    </Card>
  );
}

export function DecisionUnavailable() {
  return (
    <Card>
      <CardTitle>Decision record</CardTitle>
      <p className="text-sm text-slate-600" data-testid="decision-unavailable">Your role cannot view the decision record.</p>
    </Card>
  );
}

function labelOf(codes: ReviewCodes | null, code: string | null) {
  if (!code) return null;
  const all = [...(codes?.overrideReasons ?? []), ...(codes?.declineReasons ?? []), ...(codes?.infoItems ?? [])];
  return all.find((c) => c.code === code)?.label ?? code;
}

export function ReviewHistory({ review, codes }: { review: Review; codes: ReviewCodes | null }) {
  const empty = review.infoRequests.length + review.recommendations.length + review.approvalDecisions.length === 0;
  if (empty) return null;
  return (
    <Card data-testid="review-history">
      <CardTitle>Referral review</CardTitle>
      <div className="space-y-3 text-sm">
        {review.infoRequests.map((r) => (
          <div key={r.id} className="rounded-[10px] bg-slate-050 p-3">
            <p className="font-semibold">Information request · {r.status} · due {r.dueDate}</p>
            <p>{r.items.map((i) => labelOf(codes, i)).join(", ")}</p>
            {r.analysis && (
              <p className="mt-1 flex flex-wrap items-center gap-2">
                Statement analysis <SimulatedTag provider={r.analysis.provider} />
                {r.analysis.available
                  ? <>average salary credit <strong className="font-mono">{peso(r.analysis.averageSalaryCreditCentavos)}</strong></>
                  : <Badge tone="bad">unavailable ({r.analysis.reason})</Badge>}
              </p>
            )}
          </div>
        ))}
        {review.recommendations.map((r) => (
          <div key={r.id} className="rounded-[10px] bg-slate-050 p-3" data-testid="recommendation">
            <p className="font-semibold">
              Recommendation · {r.action.replace("_", " ").toLowerCase()}
              {r.override && (
                <Badge tone={r.overrideLevel === "ABOVE" ? "bad" : "warn"} className="ml-2">
                  {r.overrideLevel === "ABOVE" ? "Override above threshold" : "Override below threshold"}
                </Badge>
              )}
            </p>
            {r.amountCentavos && (
              <p className="font-mono">
                {peso(r.amountCentavos)} / {months(r.tenorMonths!)} at {r.monthlyRatePct}% a month · interest {peso(r.interestCentavos)} · total {peso(r.totalRepayableCentavos)} · DTI after {ratioPct(r.dtiAfterLoan)}
              </p>
            )}
            {(r.overrideReason || r.declineReason) && <p>Reason: {labelOf(codes, r.overrideReason ?? r.declineReason)}</p>}
            <p className="text-slate-600">“{r.rationale}”</p>
          </div>
        ))}
        {review.approvalDecisions.map((a) => (
          <div key={a.id} className="rounded-[10px] bg-slate-050 p-3">
            <p className="font-semibold">
              Approver decision · {a.action.toLowerCase()}
              {a.secondApprovalOfOverride && <Badge tone="info" className="ml-2">Second approval of override</Badge>}
            </p>
            {a.approvedTerms && <p className="font-mono">Approved {peso(a.approvedTerms.amountCentavos)} / {months(a.approvedTerms.tenorMonths!)} · total {peso(a.approvedTerms.totalRepayableCentavos)}</p>}
            {a.declineReason && <p>Reason: {labelOf(codes, a.declineReason)}</p>}
            {a.note && <p className="text-slate-600">“{a.note}”</p>}
          </div>
        ))}
      </div>
    </Card>
  );
}

function Pair({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="font-mono text-sm">{children}</dd>
    </div>
  );
}

export function OfferSection({ offer }: { offer: Offer }) {
  return (
    <Card data-testid="offer">
      <CardTitle>Offer and disclosure</CardTitle>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Pair label="Amount">{peso(offer.amountCentavos)}</Pair>
        <Pair label="Term">{months(offer.tenorMonths)} at {offer.monthlyRatePct}%/mo</Pair>
        <Pair label="Processing fee">{peso(offer.processingFeeCentavos)}</Pair>
        <Pair label="Net proceeds">{peso(offer.netProceedsCentavos)}</Pair>
        <Pair label="Instalment">{peso(offer.instalmentCentavos)}{offer.lastInstalmentCentavos !== offer.instalmentCentavos && <> (last {peso(offer.lastInstalmentCentavos)})</>}</Pair>
        <Pair label="Total of payments">{peso(offer.totalRepayableCentavos)}</Pair>
        <Pair label="Interest">{peso(offer.interestCentavos)}</Pair>
        <Pair label="Effective rate">{offer.effectiveAnnualRatePct}% a year</Pair>
        <Pair label="Late payment">{offer.latePaymentPenalty}</Pair>
      </dl>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        Signed {offer.documents.length} documents <SimulatedTag provider={offer.signature.provider} />
        <span className="font-mono">{offer.signature.envelopeReference}</span> · {dateTime(offer.signature.signedAt)}
      </p>
    </Card>
  );
}

export function BookingSection({ booking }: { booking: Booking }) {
  return (
    <Card data-testid="booking">
      <CardTitle>Booking</CardTitle>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Pair label="Core key"><span data-testid="core-key">{booking.coreIdempotencyKey}</span></Pair>
        <Pair label="Payout key">{booking.disbursementIdempotencyKey}</Pair>
        <Pair label="Attempts"><span data-testid="attempts">{booking.attempts}</span></Pair>
        <Pair label="Pays to">{booking.destinationAccount}</Pair>
      </dl>
      {booking.lastError && <p className="mt-3 rounded-[10px] bg-red-050 p-2 text-sm text-red-700" data-testid="last-error">{booking.lastError}</p>}
      {booking.accountNumber && (
        <p className="mt-3 text-sm">
          Loan account{" "}
          <Link href={`/loan-accounts/${encodeURIComponent(booking.accountNumber)}`} className="font-mono font-semibold text-blue-700 hover:underline" data-testid="account-link">
            {booking.accountNumber}
          </Link>{" "}
          <SimulatedTag provider="SimCore" />
        </p>
      )}
      {booking.payout && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="payout">
          Paid <strong className="font-mono">{peso(booking.payout.amountCentavos)}</strong> to {booking.payout.destination}
          <SimulatedTag provider={booking.payout.provider} />
        </p>
      )}
    </Card>
  );
}

export function ActivityTimeline({ entries }: { entries: ActivityEntry[] }) {
  return (
    <Card>
      <CardTitle>Activity history</CardTitle>
      <ol className="space-y-3" data-testid="timeline">
        {entries.map((e) => (
          <li key={e.id} className="relative border-l-2 border-lavender pl-4" data-testid="timeline-entry">
            <span className="absolute -left-[5px] top-1.5 size-2 rounded-full bg-ink-700" />
            <p className="text-sm">
              <strong>{e.actor.displayName}</strong>
              <span className="text-slate-500"> · {e.actorRole}</span>
              {e.actorRole === "BORROWER" && <> <SimulatedTag /></>}
            </p>
            <p className="font-mono text-xs text-ink-800">{e.action}</p>
            {(e.fromStatus || e.toStatus) && <p className="text-xs text-slate-600">{e.fromStatus ?? "—"} → {e.toStatus ?? "—"}</p>}
            <p className="text-[11px] text-slate-500">{dateTime(e.createdAt)}</p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
