import { DecisionResultJson, reasonCode, ReasonCode, Role } from '@whitebank/core';
import { Applicant, CaseActivity, DecisionRecord, LoanApplication, StaffUser } from '../database/entities';

const reasons = (codes: ReasonCode[]) => codes.map((code) => ({ code, staffText: reasonCode(code).staffText }));

export function decisionSummary(d: DecisionRecord) {
  return {
    id: d.id,
    outcome: d.outcome,
    score: d.score,
    grade: d.grade,
    reasonCodes: reasons(d.reasonCodes),
    decidedAt: d.decidedAt.toISOString(),
  };
}

/** Roles that may see applicant personal and financial data (same as GET /applicants). */
export const APPLICANT_DATA_ROLES: readonly Role[] = [Role.LOAN_OFFICER, Role.APPROVER, Role.COMPLIANCE];

/**
 * Decision record view. Roles outside APPLICANT_DATA_ROLES (loan operations) get the applicant
 * snapshot reduced to id and name, so the record cannot be used to bypass the applicant directory.
 */
export function decisionView(d: DecisionRecord, viewer: Role) {
  const inputs = APPLICANT_DATA_ROLES.includes(viewer)
    ? d.inputs
    : { ...d.inputs, applicant: { id: d.inputs.applicant.id, fullName: d.inputs.applicant.fullName } };
  return {
    id: d.id,
    applicationId: d.applicationId,
    outcome: d.outcome,
    score: d.score,
    grade: d.grade,
    pd: d.pd,
    metrics: d.metrics,
    ruleResults: d.ruleResults,
    referralTriggers: d.referralTriggers,
    reasonCodes: reasons(d.reasonCodes),
    terms: d.terms,
    ruleSetVersion: d.ruleSetVersion,
    scorecardVersion: d.scorecardVersion,
    inputs,
    decidedAt: d.decidedAt.toISOString(),
  };
}

/** The stored result in the engine's JSON form, for replay comparison. */
export function storedResult(d: DecisionRecord): DecisionResultJson {
  return {
    outcome: d.outcome,
    score: d.score,
    grade: d.grade,
    pd: d.pd,
    metrics: d.metrics,
    ruleResults: d.ruleResults,
    referralTriggers: d.referralTriggers,
    reasonCodes: d.reasonCodes,
    terms: d.terms,
    ruleSetVersion: d.ruleSetVersion,
    scorecardVersion: d.scorecardVersion,
  };
}

/** Application view: money as integer strings, no government ID (spec "Application view fields"). */
export function applicationView(a: LoanApplication, applicant: Applicant, creator: StaffUser, decision: DecisionRecord | null) {
  return {
    id: a.id,
    reference: a.reference,
    applicant: { id: applicant.id, fullName: applicant.fullName },
    productCode: a.productCode,
    productConfigVersion: a.productConfigVersion,
    amountCentavos: a.amountCentavos.toString(),
    tenorMonths: a.tenorMonths,
    status: a.status,
    consent: {
      creditCheck: a.consentCreditCheck,
      dataProcessing: a.consentDataProcessing,
      termsAccepted: a.consentTerms,
      termsVersion: a.termsVersion,
      channel: a.channel,
      capturedAt: a.consentCapturedAt.toISOString(),
    },
    createdBy: { id: creator.id, displayName: creator.displayName },
    createdAt: a.createdAt.toISOString(),
    decision: decision ? decisionSummary(decision) : null,
  };
}

/** Activity detail keys that carry applicant financial figures. */
const FINANCIAL_DETAIL_KEYS = ['previousVerifiedIncomeCentavos', 'verifiedIncomeCentavos', 'dtiAfterLoan'];

/**
 * Roles outside APPLICANT_DATA_ROLES (loan operations) get activity details without applicant
 * financial figures, so the history cannot bypass the applicant directory or the review read.
 */
function redactDetail(detail: Record<string, unknown>, viewer: Role): Record<string, unknown> {
  if (APPLICANT_DATA_ROLES.includes(viewer)) return detail;
  const out = Object.fromEntries(Object.entries(detail).filter(([k]) => !FINANCIAL_DETAIL_KEYS.includes(k)));
  const analysis = detail.analysis as { available?: unknown; provider?: unknown; simulated?: unknown } | undefined;
  if (analysis && typeof analysis === 'object') {
    out.analysis = { available: analysis.available, provider: analysis.provider, simulated: analysis.simulated };
  }
  return out;
}

export function activityView(e: CaseActivity, actorName: string | undefined, viewer: Role) {
  return {
    id: e.id,
    action: e.action,
    actor:
      e.actorId !== null
        ? { id: e.actorId, displayName: actorName ?? 'Unknown user' }
        : { id: null, displayName: e.actorRole === 'BORROWER' ? 'Borrower (SIMULATED)' : 'SYSTEM' },
    actorRole: e.actorRole,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    detail: redactDetail(e.detail, viewer),
    createdAt: e.createdAt.toISOString(),
  };
}
