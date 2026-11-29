import { INestApplication } from '@nestjs/common';
import { CORE_BANKING, CoreBankingPort, CreateLoanAccountRequest, LoanAccountCreated } from '@whitebank/contracts';
import { buildSchedule } from '@whitebank/core';
import { DataSource } from 'typeorm';
import { createTestApp } from './app-factory';
import { resetApplications } from './helpers';
import { Flow } from './booking-helpers';
import { setup } from './review-helpers';

/** A core whose schedule is off by one centavo in the first row; it returns the same answer per key. */
class OffByOneCore implements CoreBankingPort {
  readonly provider = 'FaultyCore';
  readonly simulated = true;
  async createLoanAccount(req: CreateLoanAccountRequest): Promise<LoanAccountCreated> {
    const rows = buildSchedule({
      principal: BigInt(req.principalCentavos), interest: BigInt(req.interestCentavos), tenor: req.tenorMonths, disbursementDate: req.disbursementDate,
    }).map((r) => ({
      number: r.number, dueDate: r.dueDate, principalCentavos: r.principalCentavos.toString(),
      interestCentavos: r.interestCentavos.toString(), totalCentavos: r.totalCentavos.toString(),
    }));
    rows[0] = { ...rows[0], interestCentavos: (BigInt(rows[0].interestCentavos) + 1n).toString(), totalCentavos: (BigInt(rows[0].totalCentavos) + 1n).toString() };
    return { provider: this.provider, simulated: true, accountNumber: 'LN-2026-7777', created: true, disbursementDate: req.disbursementDate, schedule: rows };
  }
}

describe('core schedule that does not reconcile (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;

  beforeAll(async () => {
    app = await createTestApp([], [{ token: CORE_BANKING, value: new OffByOneCore() }]);
    ds = app.get(DataSource);
    await resetApplications(ds);
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  it('stores no account and fails every retry the same way (scenario "Schedule that does not reconcile is rejected")', async () => {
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
