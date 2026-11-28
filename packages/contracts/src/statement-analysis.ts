import type { ProviderIdentity } from './errors';

export interface StatementAnalysisRequest {
  applicantId: string;
  fullName: string;
}

/** Bank-statement analysis over the last `months`. Money as integer-centavo strings (ADR 0002 R2). */
export interface StatementAnalysis {
  provider: string;
  simulated: boolean;
  reference: string;
  months: number;
  averageSalaryCreditCentavos: string;
  recurringObligationsCentavos: string;
  returnedItems: number;
  gamblingOrLendingApps: boolean;
}

/** Statement analysis. Rejects with ProviderUnavailableError on outage or timeout. */
export interface StatementAnalysisPort extends ProviderIdentity {
  analyse(request: StatementAnalysisRequest): Promise<StatementAnalysis>;
}

export const STATEMENT_ANALYSIS = Symbol('STATEMENT_ANALYSIS');
