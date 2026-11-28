import { ProviderUnavailableError } from '@whitebank/contracts';

/** Rejects with ProviderUnavailableError('TIMEOUT') if `work` has not settled within `ms` (design D5). */
export function withDeadline<T>(work: Promise<T>, ms: number, provider: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ProviderUnavailableError('TIMEOUT', provider)), ms);
    timer.unref();
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/** Simulated hang: settles only after `ms`, without keeping the process alive. */
export function hang(ms: number, provider: string): Promise<never> {
  return new Promise<never>((_, reject) => {
    setTimeout(() => reject(new ProviderUnavailableError('TIMEOUT', provider)), ms).unref();
  });
}
