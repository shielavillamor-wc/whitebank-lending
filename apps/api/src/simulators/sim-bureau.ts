import { randomBytes } from 'node:crypto';
import { BureauReport, BureauRequest, CreditBureauPort, ProviderUnavailableError } from '@whitebank/contracts';
import { Repository } from 'typeorm';
import { Applicant } from '../database/entities';
import { SimulatorControl } from './simulator-control.service';
import { hang } from './with-deadline';

const TRADE_LINES = { FULL: 6, THIN: 1, NONE: 0 } as const;

/**
 * SIMULATED credit bureau. Derives the report from the synthetic applicant row; never calls a
 * network service. Seeded applicants have no recent missed payment.
 */
export class SimBureau implements CreditBureauPort {
  readonly provider = 'SimBureau';
  readonly simulated = true;

  constructor(
    private readonly applicants: Repository<Applicant>,
    private readonly control: SimulatorControl,
    private readonly timeoutMs: number,
  ) {}

  async getReport(req: BureauRequest): Promise<BureauReport> {
    const mode = this.control.mode('credit-bureau');
    if (mode === 'OUTAGE') throw new ProviderUnavailableError('OUTAGE', this.provider);
    if (mode === 'TIMEOUT') return hang(this.timeoutMs + 1000, this.provider);

    const a = await this.applicants.findOneBy({ id: req.applicantId });
    const fileType = a?.bureauFile ?? 'NONE';
    return {
      provider: this.provider,
      simulated: true,
      reference: `SB-${randomBytes(4).toString('hex').toUpperCase()}`,
      fileType,
      tradeLines: TRADE_LINES[fileType],
      existingDefault: a?.existingDefault ?? false,
      recentMissedPayment: false,
      retrievedAt: new Date().toISOString(),
    };
  }
}
