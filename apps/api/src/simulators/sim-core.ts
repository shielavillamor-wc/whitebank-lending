import { buildSchedule } from '@whitebank/core';
import {
  CoreBankingPort, CoreScheduleRow, CreateLoanAccountRequest, LoanAccountCreated, ProviderUnavailableError,
} from '@whitebank/contracts';
import { DataSource } from 'typeorm';
import { hang } from './hang';
import { SimulatorControl } from './simulator-control.service';

interface StoredAccount {
  account_number: string;
  request: CreateLoanAccountRequest;
  schedule: CoreScheduleRow[];
}

/**
 * SIMULATED core banking. Keeps its own synthetic store (`sim_core_account`), keyed by idempotency
 * key: the same key always returns the same account and never creates a second one. Writes go
 * through the default data source, committing on their own, never through a caller's transaction
 * (design D3). The schedule follows ADR 0002 R4 via the shared pure function (PRD P2).
 */
export class SimCore implements CoreBankingPort {
  readonly provider = 'SimCore';
  readonly simulated = true;

  constructor(
    private readonly ds: DataSource,
    private readonly control: SimulatorControl,
    private readonly timeoutMs: number,
  ) {}

  async createLoanAccount(req: CreateLoanAccountRequest): Promise<LoanAccountCreated> {
    const mode = this.control.mode('core-banking');
    if (mode === 'OUTAGE') throw new ProviderUnavailableError('OUTAGE', this.provider);
    if (mode === 'TIMEOUT') return hang(this.timeoutMs + 1000, this.provider);

    const existing = await this.find(req.idempotencyKey);
    if (existing) return this.answer(existing, false);

    const schedule: CoreScheduleRow[] = buildSchedule({
      principal: BigInt(req.principalCentavos),
      interest: BigInt(req.interestCentavos),
      tenor: req.tenorMonths,
      disbursementDate: req.disbursementDate,
    }).map((r) => ({
      number: r.number,
      dueDate: r.dueDate,
      principalCentavos: r.principalCentavos.toString(),
      interestCentavos: r.interestCentavos.toString(),
      totalCentavos: r.totalCentavos.toString(),
    }));
    const year = req.disbursementDate.slice(0, 4);
    const inserted: Array<{ account_number: string }> = await this.ds.query(
      `INSERT INTO sim_core_account (idempotency_key, account_number, request, schedule)
       VALUES ($1, 'LN-' || $2 || '-' || nextval('sim_core_account_seq'), $3, $4)
       ON CONFLICT (idempotency_key) DO NOTHING RETURNING account_number`,
      [req.idempotencyKey, year, JSON.stringify(req), JSON.stringify(schedule)],
    );
    const stored = await this.find(req.idempotencyKey);
    if (!stored) throw new Error('SimCore: account vanished after insert');
    // The account now exists; in this mode the answer never reaches the caller.
    if (mode === 'TIMEOUT_AFTER_CREATE') return hang(this.timeoutMs + 1000, this.provider);
    return this.answer(stored, inserted.length === 1);
  }

  private async find(key: string): Promise<StoredAccount | null> {
    const rows: StoredAccount[] = await this.ds.query(
      `SELECT account_number, request, schedule FROM sim_core_account WHERE idempotency_key = $1`,
      [key],
    );
    return rows[0] ?? null;
  }

  private answer(a: StoredAccount, created: boolean): LoanAccountCreated {
    return {
      provider: this.provider,
      simulated: true,
      accountNumber: a.account_number,
      created,
      disbursementDate: a.request.disbursementDate,
      schedule: a.schedule,
    };
  }
}
