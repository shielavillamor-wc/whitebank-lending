import type { Grade } from '../roles';
import type { ReasonCode } from './catalogue';

export type BureauFileType = 'FULL' | 'THIN' | 'NONE';
export type ProviderFailure = 'OUTAGE' | 'TIMEOUT';

/** Provider identity, recorded whether or not the call succeeded. */
interface ProviderLabel {
  provider: string;
  simulated: boolean;
}

export type BureauInput =
  | (ProviderLabel & {
      available: true;
      reference: string;
      fileType: BureauFileType;
      tradeLines: number;
      existingDefault: boolean;
      recentMissedPayment: boolean;
      retrievedAt: string;
    })
  | (ProviderLabel & { available: false; reason: ProviderFailure });

export type AmlInput =
  | (ProviderLabel & { available: true; reference: string; match: boolean; list: string | null })
  | (ProviderLabel & { available: false; reason: ProviderFailure });

/** Applicant attributes the engine reads. Never includes the government ID. */
export interface ApplicantSnapshot {
  id: string;
  fullName: string;
  dateOfBirth: string;
  employer: string;
  declaredIncomeCentavos: bigint;
  verifiedIncomeCentavos: bigint | null;
  obligationsCentavos: bigint;
  customerSince: string | null;
}

export interface ProductSnapshot {
  code: string;
  configVersion: string;
  autoApprovalLimitCentavos: bigint;
  rateByGrade: Record<Grade, string>;
}

/** Everything a decision depends on (ADR 0004 R2). */
export interface DecisionInput {
  decisionDate: string;
  amountCentavos: bigint;
  tenorMonths: number;
  applicant: ApplicantSnapshot;
  product: ProductSnapshot;
  bureau: BureauInput;
  aml: AmlInput;
}

export type Outcome = 'APPROVE' | 'REFER' | 'DECLINE';
export type RuleKey =
  | 'age'
  | 'sanctions'
  | 'existing-default'
  | 'bureau-file'
  | 'dti-after-loan'
  | 'income-mismatch'
  | 'auto-approval-limit';
export type RuleOutcome = 'PASS' | 'FAIL' | 'WARN';

export interface RuleResult {
  rule: RuleKey;
  result: RuleOutcome;
  value: string;
}

export interface DecisionMetrics {
  dtiExisting: string | null;
  dtiAfterLoan: string | null;
  incomeMismatch: string | null;
}

export interface IndicativeTerms {
  monthlyRatePct: string;
  interestCentavos: bigint;
  totalRepayableCentavos: bigint;
}

export interface DecisionResult {
  outcome: Outcome;
  score: number | null;
  grade: Grade | null;
  pd: string | null;
  metrics: DecisionMetrics;
  ruleResults: RuleResult[];
  /** Codes that caused a referral (R01–R08). */
  referralTriggers: ReasonCode[];
  /** Every code on the decision, in code order. Empty for APPROVE. */
  reasonCodes: ReasonCode[];
  terms: IndicativeTerms | null;
  ruleSetVersion: string;
  scorecardVersion: string;
}
