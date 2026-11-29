import { INestApplication } from '@nestjs/common';
import { CORE_BANKING, CoreBankingPort, CoreScheduleRow, CreateLoanAccountRequest, LoanAccountCreated } from '@whitebank/contracts';
import { buildSchedule } from '@whitebank/core';
import { DataSource } from 'typeorm';
import { createTestApp } from './app-factory';
import { resetApplications } from './helpers';
import { Flow } from './booking-helpers';
import { setup } from './review-helpers';

type Tamper = (rows: CoreScheduleRow[]) => CoreScheduleRow[];

/** A fake core that answers with the agreed schedule after `tamper`, the same answer for every call. */
class FaultyCore implements CoreBankingPort {
  readonly provider = 'FaultyCore';
  readonly simulated = true;
  constructor(private readonly tamper: Tamper, private readonly accountNumber = 'LN-2026-7777') {}
  async createLoanAccount(req: CreateLoanAccountRequest): Promise<LoanAccountCreated> {
    const rows = buildSchedule({
      principal: BigInt(req.principalCentavos), interest: BigInt(req.interestCentavos), tenor: req.tenorMonths, disbursementDate: req.disbursementDate,
    }).map((r) => ({
      number: r.number, dueDate: r.dueDate, principalCentavos: r.principalCentavos.toString(),
      interestCentavos: r.interestCentavos.toString(), totalCentavos: r.totalCentavos.toString(),
    }));
    return { provider: this.provider, simulated: true, accountNumber: this.accountNumber, created: true, disbursementDate: req.disbursementDate, schedule: this.tamper(rows) };
  }
}

const shift = (rows: CoreScheduleRow[], i: number, field: 'interestCentavos' | 'principalCentavos', by: bigint) => {
  const r = rows[i];
  rows[i] = { ...r, [field]: (BigInt(r[field]) + by).toString(), totalCentavos: (BigInt(r.totalCentavos) + by).toString() };
  return rows;
};

async function withCore(core: CoreBankingPort, run: (app: INestApplication, ds: DataSource) => Promise<void>) {
  const app = await createTestApp([], [{ token: CORE_BANKING, value: core }]);
  const ds = app.get(DataSource);
  await resetApplications(ds);
  try {
    await run(app, ds);
  } finally {
    await resetApplications(ds);
    await app.close();
  }
}

describe('core schedule checks (e2e)', () => {
  it('rejects a schedule off by one centavo, on every retry (scenario "Schedule that does not reconcile is rejected")', async () => {
    await withCore(new FaultyCore((rows) => shift(rows, 0, 'interestCentavos', 1n)), async (app, ds) => {
      const flow = await Flow.create(app);
      const id = await flow.submitted(await flow.f1Approved(await setup(ds)));
      const first = await flow.approve(id).expect(200);
      expect(first.body).toMatchObject({ applicationStatus: 'BOOKING_FAILED', accountNumber: null });
      expect(first.body.lastError).toMatch(/^Core schedule does not reconcile: .*interest 4320001/);
      const retry = await flow.retry(id).expect(200);
      expect(retry.body).toMatchObject({ applicationStatus: 'BOOKING_FAILED', attempts: 2 });
      expect(retry.body.lastError).toMatch(/does not reconcile/);
      const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM loan_account WHERE application_id = $1', [id]);
      expect(n).toBe(0);
    });
  });

  it('rejects a schedule that sums correctly but differs from the agreed split (scenario "Schedule that differs from the agreed terms is rejected")', async () => {
    // +1 centavo of interest on row 1, −1 on row 2: every column still sums exactly.
    await withCore(new FaultyCore((rows) => shift(shift(rows, 0, 'interestCentavos', 1n), 1, 'interestCentavos', -1n)), async (app, ds) => {
      const flow = await Flow.create(app);
      const id = await flow.submitted(await flow.f1Approved(await setup(ds)));
      const res = await flow.approve(id).expect(200);
      expect(res.body).toMatchObject({ applicationStatus: 'BOOKING_FAILED', accountNumber: null });
      expect(res.body.lastError).toMatch(/^Core schedule does not match the agreed terms \(ADR 0002 R4\) at row 1/);
      const activity = (await flow.get(`/applications/${id}/activity`, flow.tokens.marco).expect(200)).body;
      expect(activity.at(-1)).toMatchObject({ action: 'BOOKING_FAILED', actor: { displayName: 'SYSTEM' } });
    });
  });

  it('records a storage failure instead of a 500 (account number already used)', async () => {
    await withCore(new FaultyCore((rows) => rows, 'LN-2026-7777'), async (app, ds) => {
      const flow = await Flow.create(app);
      const ids = await setup(ds);
      const first = await flow.submitted(await flow.f1Approved(ids));
      await flow.approve(first).expect(200);
      const second = await flow.submitted(await flow.f2Approved(ids));
      const res = await flow.approve(second).expect(200);
      expect(res.body).toMatchObject({ applicationStatus: 'BOOKING_FAILED', attempts: 1, accountNumber: null });
      expect(res.body.lastError).toMatch(/^Could not store core account LN-2026-7777/);
    });
  });
});
