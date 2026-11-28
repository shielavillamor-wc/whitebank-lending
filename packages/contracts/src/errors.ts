export type ProviderFailureReason = 'OUTAGE' | 'TIMEOUT';

/** Raised by any adapter when its provider cannot answer. Callers fail safe (route to manual review). */
export class ProviderUnavailableError extends Error {
  constructor(
    readonly reason: ProviderFailureReason,
    readonly provider: string,
  ) {
    super(`${provider} unavailable (${reason})`);
    this.name = 'ProviderUnavailableError';
  }
}

/** Identity every adapter exposes, so records can label simulated output. */
export interface ProviderIdentity {
  readonly provider: string;
  readonly simulated: boolean;
}
