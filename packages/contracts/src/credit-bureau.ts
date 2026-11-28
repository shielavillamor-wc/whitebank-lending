import type { ProviderIdentity } from './errors';

export type BureauFileType = 'FULL' | 'THIN' | 'NONE';

export interface BureauRequest {
  applicantId: string;
  fullName: string;
  dateOfBirth: string;
  governmentId: string;
}

export interface BureauReport {
  provider: string;
  simulated: boolean;
  reference: string;
  fileType: BureauFileType;
  tradeLines: number;
  existingDefault: boolean;
  recentMissedPayment: boolean;
  retrievedAt: string;
}

/** Credit bureau. Rejects with ProviderUnavailableError on outage or timeout. */
export interface CreditBureauPort extends ProviderIdentity {
  getReport(request: BureauRequest): Promise<BureauReport>;
}

export const CREDIT_BUREAU = Symbol('CREDIT_BUREAU');
