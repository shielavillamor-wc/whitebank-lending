import { INestApplication } from '@nestjs/common';
import { CORE_BANKING, CoreBankingPort, DISBURSEMENT, DisbursementPort } from '@whitebank/contracts';
import { DataSource } from 'typeorm';
import { SimulatorControl } from '../src/simulators/simulator-control.service';
import { createTestApp } from './app-factory';
import { resetApplications } from './helpers';

/** SIMULATED core and payouts against their own synthetic stores in the test database. */
describe('simulated core banking and payouts', () => {
  let app: INestApplication;
  let ds: DataSource;
  let core: CoreBankingPort;
  let payouts: DisbursementPort;

  const request = (key: string) => ({
    idempotencyKey: key, applicationReference: 'APP-1001', borrowerName: 'Maria Santos',
    principalCentavos: '15000000', interestCentavos: '4320000', tenorMonths: 24, monthlyRatePct: '1.2', disbursementDate: '2026-11-28',
  });
  const count = async (table: string, key: string) =>
    Number((await ds.query(`SELECT count(*)::int AS n FROM ${table} WHERE idempotency_key = $1`, [key]))[0].n);

  beforeAll(async () => {
    app = await createTestApp();
    ds = app.get(DataSource);
    core = app.get(CORE_BANKING);
    payouts = app.get(DISBURSEMENT);
  });
  beforeEach(async () => {
    app.get(SimulatorControl).reset();
    await resetApplications(ds);
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  it('returns the same account for the same key (scenario "Simulated core is idempotent by key")', async () => {
    const first = await core.createLoanAccount(request('bk-APP-1001-00000001'));
    const second = await core.createLoanAccount(request('bk-APP-1001-00000001'));
    expect(first).toMatchObject({ provider: 'SimCore', simulated: true, accountNumber: 'LN-2026-1201', created: true });
    expect(second).toMatchObject({ accountNumber: 'LN-2026-1201', created: false });
    expect(second.schedule).toEqual(first.schedule);
    expect(first.schedule).toHaveLength(24);
    expect(first.schedule[0]).toEqual({ number: 1, dueDate: '2026-12-28', principalCentavos: '625000', interestCentavos: '180000', totalCentavos: '805000' });
    expect(await count('sim_core_account', 'bk-APP-1001-00000001')).toBe(1);
    expect((await core.createLoanAccount(request('bk-APP-1001-00000002'))).accountNumber).toBe('LN-2026-1202');
  });

  it('stores the account then times out (scenario "Account created but the answer lost")', async () => {
    app.get(SimulatorControl).set('core-banking', 'TIMEOUT_AFTER_CREATE');
    const started = Date.now();
    const call = core.createLoanAccount(request('bk-APP-1001-00000003'));
    // The caller would give up after PROVIDER_TIMEOUT_MS; the account exists regardless.
    await new Promise((r) => setTimeout(r, 100));
    expect(await count('sim_core_account', 'bk-APP-1001-00000003')).toBe(1);
    await expect(call).rejects.toMatchObject({ reason: 'TIMEOUT' });
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('pays once per key (scenario "Simulated payout is idempotent by key")', async () => {
    const body = { idempotencyKey: 'db-APP-1001-00000001', accountNumber: 'LN-2026-1201', amountCentavos: '14700000', destinationAccount: 'Synthetic Savings ••4410' };
    const first = await payouts.disburse(body);
    const second = await payouts.disburse(body);
    expect(first).toMatchObject({ provider: 'SimPayouts', simulated: true, created: true });
    expect(second).toMatchObject({ payoutReference: first.payoutReference, created: false });
    expect(await count('sim_payout', body.idempotencyKey)).toBe(1);
  });
});
