import { DecisionResultJson, reasonCode, ReasonCode } from '@whitebank/core';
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

/** Full decision record for officers, approvers, loan operations and compliance. */
export function decisionView(d: DecisionRecord) {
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
    inputs: d.inputs,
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

export function activityView(e: CaseActivity, actorName: string | undefined) {
  return {
    id: e.id,
    action: e.action,
    actor: e.actorId === null ? { id: null, displayName: 'SYSTEM' } : { id: e.actorId, displayName: actorName ?? 'Unknown user' },
    actorRole: e.actorRole,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    detail: e.detail,
    createdAt: e.createdAt.toISOString(),
  };
}
