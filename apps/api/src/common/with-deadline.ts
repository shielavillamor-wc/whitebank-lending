import { ProviderUnavailableError } from '@whitebank/contracts';

/**
 * Rejects with ProviderUnavailableError('TIMEOUT') if `work` has not settled within `ms` (design D5).
 * Generic adapter plumbing: applies to simulated and real providers alike.
 */
export function withDeadline<T>(work: Promise<T>, ms: number, provider: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ProviderUnavailableError('TIMEOUT', provider)), ms);
    timer.unref();
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}
