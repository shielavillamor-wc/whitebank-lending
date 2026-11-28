import type { ProviderIdentity } from './errors';

export interface AmlRequest {
  fullName: string;
  dateOfBirth: string;
}

export interface AmlResult {
  provider: string;
  simulated: boolean;
  reference: string;
  match: boolean;
  /** List the match came from; null when there is no match. */
  list: string | null;
}

/** Sanctions and watchlist screening. Rejects with ProviderUnavailableError on outage or timeout. */
export interface AmlScreeningPort extends ProviderIdentity {
  screen(request: AmlRequest): Promise<AmlResult>;
}

export const AML_SCREENING = Symbol('AML_SCREENING');
