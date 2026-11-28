import { randomBytes } from 'node:crypto';
import { ProviderUnavailableError, StatementAnalysis, StatementAnalysisPort, StatementAnalysisRequest } from '@whitebank/contracts';
import { Repository } from 'typeorm';
import { Applicant } from '../database/entities';
import { hang } from './hang';
import { SimulatorControl } from './simulator-control.service';

/**
 * SIMULATED bank-statement analysis. Reads the synthetic statement income (or the declared
 * income when none is set) and obligations from the applicant row; never calls a network service.
 */
export class SimStatements implements StatementAnalysisPort {
  readonly provider = 'SimStatements';
  readonly simulated = true;

  constructor(
    private readonly applicants: Repository<Applicant>,
    private readonly control: SimulatorControl,
    private readonly timeoutMs: number,
  ) {}

  async analyse(req: StatementAnalysisRequest): Promise<StatementAnalysis> {
    const mode = this.control.mode('statement-analysis');
    if (mode === 'OUTAGE') throw new ProviderUnavailableError('OUTAGE', this.provider);
    if (mode === 'TIMEOUT') return hang(this.timeoutMs + 1000, this.provider);

    const a = await this.applicants.findOneByOrFail({ id: req.applicantId });
    return {
      provider: this.provider,
      simulated: true,
      reference: `SS-${randomBytes(4).toString('hex').toUpperCase()}`,
      months: 3,
      averageSalaryCreditCentavos: (a.statementIncomeCentavos ?? a.declaredIncomeCentavos).toString(),
      recurringObligationsCentavos: a.obligationsCentavos.toString(),
      returnedItems: 0,
      gamblingOrLendingApps: false,
    };
  }
}
