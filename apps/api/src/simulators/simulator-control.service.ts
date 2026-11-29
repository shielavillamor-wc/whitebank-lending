import { Injectable, Logger } from '@nestjs/common';

export const SIMULATOR_MODES = ['NORMAL', 'OUTAGE', 'TIMEOUT', 'TIMEOUT_AFTER_CREATE'] as const;
export type SimulatorMode = (typeof SIMULATOR_MODES)[number];

export const SIMULATED_SERVICES = {
  'credit-bureau': 'SimBureau',
  'aml-screening': 'SimAML',
  'statement-analysis': 'SimStatements',
  'e-signature': 'SimESign',
  'core-banking': 'SimCore',
  disbursement: 'SimPayouts',
} as const;
export type SimulatedService = keyof typeof SIMULATED_SERVICES;

/** Modes each service supports; only the core can fail after creating (design D3). */
export function allowedModes(service: SimulatedService): readonly SimulatorMode[] {
  return service === 'core-banking' ? SIMULATOR_MODES : ['NORMAL', 'OUTAGE', 'TIMEOUT'];
}

export function isSimulatedService(s: string): s is SimulatedService {
  return Object.prototype.hasOwnProperty.call(SIMULATED_SERVICES, s);
}

/**
 * In-memory failure modes for the simulated providers (design D5). Single API instance only;
 * a restart resets every simulator to NORMAL, which is the safe default.
 */
@Injectable()
export class SimulatorControl {
  private readonly logger = new Logger('SimulatorControl');
  private readonly modes = new Map<SimulatedService, SimulatorMode>(
    (Object.keys(SIMULATED_SERVICES) as SimulatedService[]).map((s) => [s, 'NORMAL']),
  );

  mode(service: SimulatedService): SimulatorMode {
    return this.modes.get(service)!;
  }

  list() {
    return (Object.keys(SIMULATED_SERVICES) as SimulatedService[]).map((service) => ({
      service,
      provider: SIMULATED_SERVICES[service],
      mode: this.mode(service),
      simulated: true as const,
    }));
  }

  set(service: SimulatedService, mode: SimulatorMode, actor = 'system'): void {
    if (!allowedModes(service).includes(mode)) throw new RangeError(`${service} does not support mode ${mode}`);
    const from = this.mode(service);
    this.modes.set(service, mode);
    this.logger.log(`SIMULATED ${service} mode ${from} -> ${mode} by ${actor}`);
  }

  /** Test helper: back to NORMAL everywhere. */
  reset(): void {
    for (const s of this.modes.keys()) this.modes.set(s, 'NORMAL');
  }
}
