import { parseCentavos } from '../money';
import type { Grade } from '../roles';
import { decide } from './decide';
import { ruleSet } from './rule-sets';
import type { DecisionInput, DecisionResult, IndicativeTerms } from './types';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** Stored form of DecisionInput: money as integer strings (ADR 0002 R2, design D7). */
export interface DecisionInputJson {
  decisionDate: string;
  amountCentavos: string;
  tenorMonths: number;
  applicant: {
    id: string;
    fullName: string;
    dateOfBirth: string;
    employer: string;
    declaredIncomeCentavos: string;
    verifiedIncomeCentavos: string | null;
    obligationsCentavos: string;
    customerSince: string | null;
  };
  product: { code: string; configVersion: string; autoApprovalLimitCentavos: string; rateByGrade: Record<Grade, string> };
  bureau: DecisionInput['bureau'];
  aml: DecisionInput['aml'];
}

export interface IndicativeTermsJson {
  monthlyRatePct: string;
  interestCentavos: string;
  totalRepayableCentavos: string;
}

export type DecisionResultJson = Omit<DecisionResult, 'terms'> & { terms: IndicativeTermsJson | null };

export function serializeDecisionInput(i: DecisionInput): DecisionInputJson {
  const a = i.applicant;
  return {
    decisionDate: i.decisionDate,
    amountCentavos: i.amountCentavos.toString(),
    tenorMonths: i.tenorMonths,
    applicant: {
      id: a.id,
      fullName: a.fullName,
      dateOfBirth: a.dateOfBirth,
      employer: a.employer,
      declaredIncomeCentavos: a.declaredIncomeCentavos.toString(),
      verifiedIncomeCentavos: a.verifiedIncomeCentavos === null ? null : a.verifiedIncomeCentavos.toString(),
      obligationsCentavos: a.obligationsCentavos.toString(),
      customerSince: a.customerSince,
    },
    product: {
      code: i.product.code,
      configVersion: i.product.configVersion,
      autoApprovalLimitCentavos: i.product.autoApprovalLimitCentavos.toString(),
      rateByGrade: { ...i.product.rateByGrade },
    },
    bureau: { ...i.bureau },
    aml: { ...i.aml },
  };
}

export function parseDecisionInput(j: DecisionInputJson): DecisionInput {
  const a = j.applicant;
  return {
    decisionDate: j.decisionDate,
    amountCentavos: parseCentavos(j.amountCentavos),
    tenorMonths: j.tenorMonths,
    applicant: {
      id: a.id,
      fullName: a.fullName,
      dateOfBirth: a.dateOfBirth,
      employer: a.employer,
      declaredIncomeCentavos: parseCentavos(a.declaredIncomeCentavos),
      verifiedIncomeCentavos: a.verifiedIncomeCentavos === null ? null : parseCentavos(a.verifiedIncomeCentavos),
      obligationsCentavos: parseCentavos(a.obligationsCentavos),
      customerSince: a.customerSince,
    },
    product: {
      code: j.product.code,
      configVersion: j.product.configVersion,
      autoApprovalLimitCentavos: parseCentavos(j.product.autoApprovalLimitCentavos),
      rateByGrade: { ...j.product.rateByGrade },
    },
    bureau: { ...j.bureau },
    aml: { ...j.aml },
  };
}

export function termsToJson(t: IndicativeTerms | null): IndicativeTermsJson | null {
  return t === null
    ? null
    : {
        monthlyRatePct: t.monthlyRatePct,
        interestCentavos: t.interestCentavos.toString(),
        totalRepayableCentavos: t.totalRepayableCentavos.toString(),
      };
}

export function decisionResultToJson(r: DecisionResult): DecisionResultJson {
  return { ...r, terms: termsToJson(r.terms) };
}

/** Key-order independent equality (jsonb does not keep key order). */
function canonical(v: unknown): Json {
  if (v === null || typeof v !== 'object') return v as Json;
  if (Array.isArray(v)) return v.map(canonical);
  return Object.fromEntries(
    Object.keys(v as object)
      .sort()
      .map((k) => [k, canonical((v as Record<string, unknown>)[k])]),
  );
}

export function sameDecision(a: DecisionResultJson, b: DecisionResultJson): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

/**
 * Re-runs stored inputs through the stored rule-set version (ADR 0004 R2). Throws if the stored
 * scorecard version is not the one that rule set uses.
 */
export function replay(inputs: DecisionInputJson, ruleSetVersion: string, scorecardVersion: string): DecisionResultJson {
  const rs = ruleSet(ruleSetVersion);
  if (rs.scorecard.version !== scorecardVersion) {
    throw new RangeError(`Rule set ${ruleSetVersion} uses ${rs.scorecard.version}, not ${scorecardVersion}`);
  }
  return decisionResultToJson(decide(parseDecisionInput(inputs), rs));
}
