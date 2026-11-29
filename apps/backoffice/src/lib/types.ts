/** Shapes the API returns (money as integer-centavo strings, ADR 0002 R2). */
import type { ApplicationStatus, Role } from "@whitebank/core";

export interface ReasonRef {
  code: string;
  staffText: string;
}

export interface Application {
  id: string;
  reference: string;
  applicant: { id: string; fullName: string };
  productCode: string;
  productConfigVersion: string;
  amountCentavos: string;
  tenorMonths: number;
  status: ApplicationStatus;
  consent: { creditCheck: boolean; dataProcessing: boolean; termsAccepted: boolean; termsVersion: string; channel: string; capturedAt: string };
  createdBy: { id: string; displayName: string };
  createdAt: string;
  decision: { id: string; outcome: string; score: number | null; grade: string | null; reasonCodes: ReasonRef[]; decidedAt: string } | null;
}

export interface ActivityEntry {
  id: string;
  action: string;
  actor: { id: string | null; displayName: string };
  actorRole: Role | "SYSTEM" | "BORROWER";
  fromStatus: string | null;
  toStatus: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface RuleResult {
  rule: string;
  result: "PASS" | "FAIL" | "WARN";
  value: string;
}

export interface ProviderInput {
  provider: string;
  simulated: boolean;
  available: boolean;
  reason?: string;
  [k: string]: unknown;
}

export interface Decision {
  id: string;
  applicationId: string;
  outcome: "APPROVE" | "REFER" | "DECLINE";
  score: number | null;
  grade: string | null;
  pd: string | null;
  metrics: { dtiExisting: string | null; dtiAfterLoan: string | null; incomeMismatch: string | null };
  ruleResults: RuleResult[];
  referralTriggers: string[];
  reasonCodes: ReasonRef[];
  terms: { monthlyRatePct: string; interestCentavos: string; totalRepayableCentavos: string } | null;
  ruleSetVersion: string;
  scorecardVersion: string;
  inputs: { bureau: ProviderInput; aml: ProviderInput; decisionDate: string; [k: string]: unknown };
  decidedAt: string;
}

export interface Replay {
  decisionRecordId: string;
  matches: boolean;
  stored: { outcome: string; score: number | null; grade: string | null };
  replayed: { outcome: string; score: number | null; grade: string | null };
}

export interface Terms {
  amountCentavos: string | null;
  tenorMonths: number | null;
  monthlyRatePct: string | null;
  interestCentavos: string | null;
  totalRepayableCentavos: string | null;
}

export interface InfoRequest {
  id: string;
  items: string[];
  message: string | null;
  dueDate: string;
  status: "OPEN" | "FULFILLED";
  requestedAt: string;
  fulfilledAt: string | null;
  analysis: (ProviderInput & { averageSalaryCreditCentavos?: string; recurringObligationsCentavos?: string; months?: number }) | null;
}

export interface Recommendation extends Terms {
  id: string;
  officerId: string;
  action: "APPROVE" | "COUNTER_OFFER" | "DECLINE";
  dtiAfterLoan: string | null;
  override: boolean;
  overrideLevel: "NONE" | "BELOW" | "ABOVE";
  overrideReason: string | null;
  declineReason: string | null;
  rationale: string;
  createdAt: string;
}

export interface ApprovalDecision {
  id: string;
  recommendationId: string;
  approverId: string;
  action: "APPROVE" | "DECLINE" | "RETURN";
  declineReason: string | null;
  note: string | null;
  overrideAcknowledged: boolean;
  secondApprovalOfOverride: boolean;
  approvedTerms: Terms | null;
  createdAt: string;
}

export interface Review {
  infoRequests: InfoRequest[];
  recommendations: Recommendation[];
  approvalDecisions: ApprovalDecision[];
}

export interface CodeEntry {
  code: string;
  label: string;
}

export interface ReviewCodes {
  infoItems: CodeEntry[];
  overrideReasons: CodeEntry[];
  declineReasons: CodeEntry[];
}

export interface Offer {
  amountCentavos: string;
  tenorMonths: number;
  monthlyRatePct: string;
  interestCentavos: string;
  totalRepayableCentavos: string;
  processingFeeCentavos: string;
  netProceedsCentavos: string;
  instalmentCentavos: string;
  lastInstalmentCentavos: string;
  effectiveAnnualRatePct: string;
  latePaymentPenalty: string;
  termsSource: string;
  documents: string[];
  signature: { provider: string; simulated: boolean; envelopeReference: string; signedAt: string };
}

export interface Booking {
  id: string;
  coreIdempotencyKey: string;
  disbursementIdempotencyKey: string;
  makerId: string;
  destinationAccount: string;
  checkerId: string | null;
  attempts: number;
  lastError: string | null;
  accountNumber: string | null;
  payout: { reference: string; amountCentavos: string; destination: string; provider: string; simulated: boolean; disbursedAt: string } | null;
  submittedAt: string;
  checkedAt: string | null;
}

export interface LoanAccount {
  accountNumber: string;
  reference: string;
  borrowerName: string;
  disbursementAccount: string | null;
  principalCentavos: string;
  interestCentavos: string;
  totalRepayableCentavos: string;
  tenorMonths: number;
  monthlyRatePct: string;
  disbursementDate: string;
  firstDueDate: string;
  maturityDate: string;
  provider: string;
  simulated: boolean;
  instalments: Array<{ number: number; dueDate: string; principalCentavos: string; interestCentavos: string; totalCentavos: string }>;
  totals: { principalCentavos: string; interestCentavos: string; totalCentavos: string };
  reconciled: boolean;
}

export interface Product {
  code: string;
  name: string;
  minAmountCentavos: string;
  maxAmountCentavos: string;
  minTenorMonths: number;
  maxTenorMonths: number;
}

export interface Applicant {
  id: string;
  fullName: string;
  employer: string;
}

export interface Simulator {
  service: string;
  provider: string;
  mode: string;
  simulated: boolean;
}
