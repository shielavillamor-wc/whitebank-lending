import { randomBytes } from 'node:crypto';
import { DisbursementPort, DisburseRequest, Payout, ProviderUnavailableError } from '@whitebank/contracts';
import { DataSource } from 'typeorm';
import { hang } from './hang';
import { SimulatorControl } from './simulator-control.service';

/**
 * SIMULATED payout service with its own store (`sim_payout`), keyed by idempotency key: the same
 * key never pays twice. Writes commit on their own, outside any caller transaction (design D3).
 */
export class SimPayouts implements DisbursementPort {
  readonly provider = 'SimPayouts';
  readonly simulated = true;

  constructor(
    private readonly ds: DataSource,
    private readonly control: SimulatorControl,
    private readonly timeoutMs: number,
  ) {}

  async disburse(req: DisburseRequest): Promise<Payout> {
    const mode = this.control.mode('disbursement');
    if (mode === 'OUTAGE') throw new ProviderUnavailableError('OUTAGE', this.provider);
    if (mode === 'TIMEOUT') return hang(this.timeoutMs + 1000, this.provider);

    const inserted: unknown[] = await this.ds.query(
      `INSERT INTO sim_payout (idempotency_key, payout_reference, request)
       VALUES ($1, $2, $3) ON CONFLICT (idempotency_key) DO NOTHING RETURNING payout_reference`,
      [req.idempotencyKey, `PO-${randomBytes(5).toString('hex').toUpperCase()}`, JSON.stringify(req)],
    );
    const [row]: Array<{ payout_reference: string; disbursed_at: Date }> = await this.ds.query(
      `SELECT payout_reference, disbursed_at FROM sim_payout WHERE idempotency_key = $1`,
      [req.idempotencyKey],
    );
    return {
      provider: this.provider,
      simulated: true,
      payoutReference: row.payout_reference,
      disbursedAt: new Date(row.disbursed_at).toISOString(),
      created: inserted.length === 1,
    };
  }
}
