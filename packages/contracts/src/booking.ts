import type { ProviderIdentity } from './errors';

export interface SignPackageRequest {
  applicationReference: string;
  signerName: string;
  documents: string[];
}

export interface SignedPackage {
  provider: string;
  simulated: boolean;
  envelopeReference: string;
  signedAt: string;
}

/** E-signature. Rejects with ProviderUnavailableError on outage or timeout. */
export interface ESignaturePort extends ProviderIdentity {
  signPackage(request: SignPackageRequest): Promise<SignedPackage>;
}
export const E_SIGNATURE = Symbol('E_SIGNATURE');

export interface CreateLoanAccountRequest {
  /** The same key always yields the same account; a repeat never creates a second one. */
  idempotencyKey: string;
  applicationReference: string;
  borrowerName: string;
  principalCentavos: string;
  interestCentavos: string;
  tenorMonths: number;
  monthlyRatePct: string;
  disbursementDate: string;
}

export interface CoreScheduleRow {
  number: number;
  dueDate: string;
  principalCentavos: string;
  interestCentavos: string;
  totalCentavos: string;
}

export interface LoanAccountCreated {
  provider: string;
  simulated: boolean;
  accountNumber: string;
  /** False when the key had already created this account. */
  created: boolean;
  disbursementDate: string;
  schedule: CoreScheduleRow[];
}

/** Core banking. Owns the loan account and its schedule (PRD P2). */
export interface CoreBankingPort extends ProviderIdentity {
  createLoanAccount(request: CreateLoanAccountRequest): Promise<LoanAccountCreated>;
}
export const CORE_BANKING = Symbol('CORE_BANKING');

export interface DisburseRequest {
  idempotencyKey: string;
  accountNumber: string;
  amountCentavos: string;
  destinationAccount: string;
}

export interface Payout {
  provider: string;
  simulated: boolean;
  payoutReference: string;
  disbursedAt: string;
  /** False when the key had already made this payout. */
  created: boolean;
}

/** Disbursement. The same key never pays twice. */
export interface DisbursementPort extends ProviderIdentity {
  disburse(request: DisburseRequest): Promise<Payout>;
}
export const DISBURSEMENT = Symbol('DISBURSEMENT');
