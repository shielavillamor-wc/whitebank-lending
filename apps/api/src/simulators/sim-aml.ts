import { randomBytes } from 'node:crypto';
import { AmlRequest, AmlResult, AmlScreeningPort, ProviderUnavailableError } from '@whitebank/contracts';
import { Repository } from 'typeorm';
import { Applicant } from '../database/entities';
import { SimulatorControl } from './simulator-control.service';
import { hang } from './with-deadline';

export const SYNTHETIC_SANCTIONS_LIST = 'Synthetic sanctions list';

/** SIMULATED AML screening against the synthetic applicant's sanctions flag. No network calls. */
export class SimAml implements AmlScreeningPort {
  readonly provider = 'SimAML';
  readonly simulated = true;

  constructor(
    private readonly applicants: Repository<Applicant>,
    private readonly control: SimulatorControl,
    private readonly timeoutMs: number,
  ) {}

  async screen(req: AmlRequest): Promise<AmlResult> {
    const mode = this.control.mode('aml-screening');
    if (mode === 'OUTAGE') throw new ProviderUnavailableError('OUTAGE', this.provider);
    if (mode === 'TIMEOUT') return hang(this.timeoutMs + 1000, this.provider);

    const a = await this.applicants.findOneBy({ fullName: req.fullName, dateOfBirth: req.dateOfBirth });
    const match = a?.sanctionsFlag ?? false;
    return {
      provider: this.provider,
      simulated: true,
      reference: `SA-${randomBytes(4).toString('hex').toUpperCase()}`,
      match,
      list: match ? SYNTHETIC_SANCTIONS_LIST : null,
    };
  }
}
