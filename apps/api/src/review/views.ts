import { ApprovalDecision, InfoRequest, Recommendation } from '../database/entities';

const str = (v: bigint | null) => (v === null ? null : v.toString());

function termsView(t: Recommendation | ApprovalDecision) {
  return {
    amountCentavos: str(t.amountCentavos),
    tenorMonths: t.tenorMonths,
    monthlyRatePct: t.monthlyRatePct,
    interestCentavos: str(t.interestCentavos),
    totalRepayableCentavos: str(t.totalRepayableCentavos),
  };
}

export function infoRequestView(r: InfoRequest) {
  return {
    id: r.id,
    applicationId: r.applicationId,
    items: r.items,
    message: r.message,
    dueDate: r.dueDate,
    status: r.status,
    requestedBy: r.requestedBy,
    requestedAt: r.requestedAt.toISOString(),
    fulfilledAt: r.fulfilledAt ? r.fulfilledAt.toISOString() : null,
    analysis: r.analysis,
  };
}

export function recommendationView(r: Recommendation) {
  return {
    id: r.id,
    applicationId: r.applicationId,
    officerId: r.officerId,
    action: r.action,
    ...termsView(r),
    dtiAfterLoan: r.dtiAfterLoan,
    override: r.override,
    overrideLevel: r.overrideLevel,
    overrideReason: r.overrideReason,
    declineReason: r.declineReason,
    rationale: r.rationale,
    createdAt: r.createdAt.toISOString(),
  };
}

export function approvalView(a: ApprovalDecision) {
  return {
    id: a.id,
    applicationId: a.applicationId,
    recommendationId: a.recommendationId,
    approverId: a.approverId,
    action: a.action,
    declineReason: a.declineReason,
    note: a.note,
    overrideAcknowledged: a.overrideAcknowledged,
    secondApprovalOfOverride: a.secondApprovalOfOverride,
    approvedTerms: a.action === 'APPROVE' ? termsView(a) : null,
    createdAt: a.createdAt.toISOString(),
  };
}
