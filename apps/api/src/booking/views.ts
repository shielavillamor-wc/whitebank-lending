import { reconcile } from '@whitebank/core';
import { Booking, LoanAccount, LoanOffer, RepaymentInstalment } from '../database/entities';

const s = (v: bigint) => v.toString();

export function offerView(o: LoanOffer) {
  return {
    id: o.id,
    applicationId: o.applicationId,
    amountCentavos: s(o.amountCentavos),
    tenorMonths: o.tenorMonths,
    monthlyRatePct: o.monthlyRatePct,
    interestCentavos: s(o.interestCentavos),
    totalRepayableCentavos: s(o.totalRepayableCentavos),
    processingFeeCentavos: s(o.processingFeeCentavos),
    netProceedsCentavos: s(o.netProceedsCentavos),
    instalmentCentavos: s(o.instalmentCentavos),
    lastInstalmentCentavos: s(o.lastInstalmentCentavos),
    effectiveAnnualRatePct: o.effectiveAnnualRatePct,
    latePaymentPenalty: o.latePaymentPenalty,
    termsSource: o.termsSource,
    documents: o.documents,
    signature: {
      provider: o.signatureProvider,
      simulated: o.signatureSimulated,
      envelopeReference: o.envelopeReference,
      signedAt: o.signedAt.toISOString(),
    },
    createdAt: o.createdAt.toISOString(),
  };
}

export function bookingView(b: Booking) {
  return {
    id: b.id,
    applicationId: b.applicationId,
    coreIdempotencyKey: b.coreIdempotencyKey,
    disbursementIdempotencyKey: b.disbursementIdempotencyKey,
    makerId: b.makerId,
    destinationAccount: b.destinationAccount,
    checkerId: b.checkerId,
    attempts: b.attempts,
    lastError: b.lastError,
    accountNumber: b.accountNumber,
    payout:
      b.payoutReference === null
        ? null
        : {
            reference: b.payoutReference,
            amountCentavos: s(b.payoutAmountCentavos!),
            destination: b.payoutDestination,
            provider: b.payoutProvider,
            simulated: b.payoutSimulated,
            disbursedAt: b.disbursedAt!.toISOString(),
          },
    submittedAt: b.submittedAt.toISOString(),
    checkedAt: b.checkedAt ? b.checkedAt.toISOString() : null,
  };
}

export function loanAccountView(
  a: LoanAccount,
  rows: RepaymentInstalment[],
  extra: { reference: string; borrowerName: string; disbursementAccount: string | null },
) {
  const totals = reconcile(
    rows.map((r) => ({ number: r.number, dueDate: r.dueDate, principalCentavos: r.principalCentavos, interestCentavos: r.interestCentavos, totalCentavos: r.totalCentavos })),
    a.principalCentavos,
    a.interestCentavos,
  );
  return {
    accountNumber: a.accountNumber,
    applicationId: a.applicationId,
    reference: extra.reference,
    borrowerName: extra.borrowerName,
    disbursementAccount: extra.disbursementAccount,
    principalCentavos: s(a.principalCentavos),
    interestCentavos: s(a.interestCentavos),
    totalRepayableCentavos: s(a.totalRepayableCentavos),
    tenorMonths: a.tenorMonths,
    monthlyRatePct: a.monthlyRatePct,
    disbursementDate: a.disbursementDate,
    firstDueDate: a.firstDueDate,
    maturityDate: a.maturityDate,
    provider: a.provider,
    simulated: a.simulated,
    instalments: rows.map((r) => ({
      number: r.number,
      dueDate: r.dueDate,
      principalCentavos: s(r.principalCentavos),
      interestCentavos: s(r.interestCentavos),
      totalCentavos: s(r.totalCentavos),
    })),
    totals: { principalCentavos: s(totals.principalCentavos), interestCentavos: s(totals.interestCentavos), totalCentavos: s(totals.totalCentavos) },
    reconciled: totals.reconciled && rows.length === a.tenorMonths,
  };
}
