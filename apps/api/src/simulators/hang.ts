import { ProviderUnavailableError } from '@whitebank/contracts';

/** SIMULATED hang for TIMEOUT mode: settles only after `ms`, without keeping the process alive. */
export function hang(ms: number, provider: string): Promise<never> {
  return new Promise<never>((_, reject) => {
    setTimeout(() => reject(new ProviderUnavailableError('TIMEOUT', provider)), ms).unref();
  });
}
