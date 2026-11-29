import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { CORE_BANKING, CoreBankingPort } from '@whitebank/contracts';
import { DataSource } from 'typeorm';
import { SimulatorControl } from '../src/simulators/simulator-control.service';
import { createTestApp } from './app-factory';
import { applicationBody, auth, expectProblem, resetApplications, tokenFor } from './helpers';
import { Flow } from './booking-helpers';
import { removeTestUsers, setup, testUser } from './review-helpers';

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('loan booking (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;
  let ids: Record<string, string>;
  let flow: Flow;

  const status = async (id: string) => (await ds.query('SELECT status FROM loan_application WHERE id = $1', [id]))[0].status;
  const count = async (sql: string, params: unknown[]) => Number((await ds.query(sql, params))[0].n);
  const sim = () => app.get(SimulatorControl);
  const bookingOf = async (id: string) => (await flow.get(`/applications/${id}/booking`, flow.tokens.marco).expect(200)).body;
  const activity = async (id: string) => (await flow.get(`/applications/${id}/activity`, flow.tokens.officer).expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    ds = app.get(DataSource);
    ids = await setup(ds);
    flow = await Flow.create(app);
  });
  beforeEach(async () => {
    sim().reset();
    await resetApplications(ds);
  });
  afterAll(async () => {
    sim().reset();
    await resetApplications(ds);
    await removeTestUsers(ds);
    await app.close();
  });

  describe('submission (task 5.1)', () => {
    it('creates the booking with two keys (scenario "Marco submits the F1 booking")', async () => {
      const id = await flow.signed(await flow.f1Approved(ids));
      const res = await flow.submit(id).expect(201);
      const [{ id: marcoId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'marco.bautista'`);
      expect(res.body.coreIdempotencyKey).toMatch(/^bk-APP-\d{4}-[0-9a-f]{8}$/);
      expect(res.body.disbursementIdempotencyKey).toMatch(/^db-APP-\d{4}-[0-9a-f]{8}$/);
      expect(res.body).toMatchObject({
        attempts: 0, makerId: marcoId, checkerId: null, accountNumber: null, payout: null,
        destinationAccount: 'Synthetic Savings ••4410', applicationStatus: 'BOOKING_PENDING_CHECK',
      });
    });

    it('blocks a second submission, sequential or concurrent (scenario "Duplicate submission blocked")', async () => {
      const id = await flow.signed(await flow.f1Approved(ids));
      await flow.submit(id).expect(201);
      const again = await flow.submit(id);
      expectProblem(again, 409);
      expect(again.body.detail).toBe('Already submitted. Duplicate blocked.');

      await resetApplications(ds);
      const id2 = await flow.signed(await flow.f1Approved(ids));
      const results = await Promise.all([flow.submit(id2), flow.submit(id2), flow.submit(id2)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
      for (const r of results.filter((x) => x.status === 409)) expect(r.body.detail).toBe('Already submitted. Duplicate blocked.');
      expect(await count('SELECT count(*)::int AS n FROM booking WHERE application_id = $1', [id2])).toBe(1);
    });

    it('requires the signed offer (scenario "Booking before signature")', async () => {
      const id = await flow.f1Approved(ids);
      const res = await flow.submit(id);
      expectProblem(res, 409);
      expect(res.body.detail).toMatch(/is APPROVED; submitting a booking is only possible when it is DOCUMENTS_SIGNED/);
    });

    it('denies every other role (scenario "Role not allowed to submit")', async () => {
      const id = await flow.signed(await flow.f1Approved(ids));
      for (const u of ['paolo.tan', 'rina.aquino', 'ella.reyes', 'diane.yu']) expectProblem(await flow.submit(id, await tokenFor(app, u)), 403);
      expect(await status(id)).toBe('DOCUMENTS_SIGNED');
    });
  });

  describe('check and execution (task 5.2)', () => {
    it('books and disburses F1 (scenarios "Ella approves and the F1 loan is disbursed", "F1 schedule")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const res = await flow.approve(id).expect(200);
      expect(res.body).toMatchObject({
        applicationStatus: 'DISBURSED', attempts: 1, lastError: null,
        payout: { amountCentavos: '14700000', destination: 'Synthetic Savings ••4410', provider: 'SimPayouts', simulated: true },
      });
      expect(res.body.accountNumber).toMatch(/^LN-2026-\d{4}$/);
      const account = (await flow.get(`/loan-accounts/${res.body.accountNumber}`, flow.tokens.marco).expect(200)).body;
      expect(account.instalments).toHaveLength(24);
      for (const r of account.instalments) expect(r).toMatchObject({ totalCentavos: '805000', principalCentavos: '625000', interestCentavos: '180000' });
      expect(account.instalments[0].dueDate).toBe('2026-12-28');
      expect(account.instalments[23].dueDate).toBe('2028-11-28');
      expect(account).toMatchObject({
        totals: { principalCentavos: '15000000', interestCentavos: '4320000', totalCentavos: '19320000' }, reconciled: true,
        disbursementDate: '2026-11-28', firstDueDate: '2026-12-28', maturityDate: '2028-11-28', provider: 'SimCore', simulated: true,
      });
    });

    it('books F2 with the remainder in the last row (scenario "F2 schedule absorbs the remainder")', async () => {
      const id = await flow.submitted(await flow.f2Approved(ids));
      const res = await flow.approve(id).expect(200);
      expect(res.body.payout.amountCentavos).toBe('11760000');
      const account = (await flow.get(`/loan-accounts/${res.body.accountNumber}`, flow.tokens.marco).expect(200)).body;
      for (const r of account.instalments.slice(0, 35)) expect(r).toMatchObject({ totalCentavos: '525333', principalCentavos: '333333', interestCentavos: '192000' });
      expect(account.instalments[35]).toMatchObject({ totalCentavos: '525345', principalCentavos: '333345', interestCentavos: '192000' });
      expect(account.totals).toEqual({ principalCentavos: '12000000', interestCentavos: '6912000', totalCentavos: '18912000' });
      expect(account.reconciled).toBe(true);
    });

    it('reuses an account the core already holds (scenario "Approval after a lost first attempt reuses the account")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const booking = await bookingOf(id);
      // As if an earlier approve crashed after the core answered: the core holds the account, we don't.
      const core = app.get<CoreBankingPort>(CORE_BANKING);
      const earlier = await core.createLoanAccount({
        idempotencyKey: booking.coreIdempotencyKey, applicationReference: 'APP-1001', borrowerName: 'Maria Santos',
        principalCentavos: '15000000', interestCentavos: '4320000', tenorMonths: 24, monthlyRatePct: '1.2', disbursementDate: '2026-11-28',
      });
      const res = await flow.approve(id).expect(200);
      expect(res.body).toMatchObject({ applicationStatus: 'DISBURSED', accountNumber: earlier.accountNumber });
      const created = (await activity(id)).find((e: { action: string }) => e.action === 'LOAN_ACCOUNT_CREATED');
      expect(created.detail.existing).toBe(true);
      expect(await count('SELECT count(*)::int AS n FROM sim_core_account WHERE idempotency_key = $1', [booking.coreIdempotencyKey])).toBe(1);
    });

    it('is refused outside pending check (scenario "Check outside pending check")', async () => {
      const signed = await flow.signed(await flow.f1Approved(ids));
      const res = await flow.approve(signed);
      expectProblem(res, 409);
      expect(res.body.detail).toMatch(/is DOCUMENTS_SIGNED; approving a booking is only possible when it is BOOKING_PENDING_CHECK/);
      await flow.submit(signed).expect(201);
      await flow.approve(signed).expect(200);
      expectProblem(await flow.approve(signed), 409);
    });

    it('denies every other role (scenario "Role not allowed to check")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      for (const u of ['marco.bautista', 'paolo.tan', 'rina.aquino', 'diane.yu']) expectProblem(await flow.approve(id, await tokenFor(app, u)), 403);
      expect(await status(id)).toBe('BOOKING_PENDING_CHECK');
    });

    it('blocks the maker from checking (scenario "Maker cannot check their own booking")', async () => {
      const makerId = await testUser(ds, 'test.maker.ops', 'LOAN_OPERATIONS');
      const maker = await tokenFor(app, 'test.maker.ops');
      const id = await flow.signed(await flow.f1Approved(ids));
      await flow.submit(id, maker).expect(201);
      await ds.query(`UPDATE staff_user SET role = 'LOAN_OPS_SUPERVISOR' WHERE id = $1`, [makerId]);
      const res = await flow.approve(id, maker);
      expectProblem(res, 403);
      expect(res.body.detail).toBe('You prepared this booking; a different user must approve it.');
      expect(await status(id)).toBe('BOOKING_PENDING_CHECK');
    });
  });

  describe('failures and retry (tasks 5.3, 5.4)', () => {
    it('fails on a core outage, then a retry books it (scenario "Core outage then retry")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const keys = await bookingOf(id);
      sim().set('core-banking', 'OUTAGE');
      const first = await flow.approve(id).expect(200);
      expect(first.body).toMatchObject({ applicationStatus: 'BOOKING_FAILED', attempts: 1, accountNumber: null });
      expect(first.body.lastError).toMatch(/Core banking unavailable \(OUTAGE\)/);
      expect(await count('SELECT count(*)::int AS n FROM loan_account WHERE application_id = $1', [id])).toBe(0);
      sim().reset();
      const retry = await flow.retry(id).expect(200);
      expect(retry.body).toMatchObject({
        applicationStatus: 'DISBURSED', attempts: 2, lastError: null,
        coreIdempotencyKey: keys.coreIdempotencyKey, disbursementIdempotencyKey: keys.disbursementIdempotencyKey,
      });
    });

    it('returns the account the core already created (scenario "Core created the account but the answer was lost")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const { coreIdempotencyKey } = await bookingOf(id);
      sim().set('core-banking', 'TIMEOUT_AFTER_CREATE');
      const first = await flow.approve(id).expect(200);
      expect(first.body.applicationStatus).toBe('BOOKING_FAILED');
      expect(first.body.lastError).toMatch(/timeout .*not known whether the account was created/);
      const [{ account_number: coreAccount }] = await ds.query('SELECT account_number FROM sim_core_account WHERE idempotency_key = $1', [coreIdempotencyKey]);
      sim().reset();
      const retry = await flow.retry(id).expect(200);
      expect(retry.body).toMatchObject({ applicationStatus: 'DISBURSED', accountNumber: coreAccount });
      expect(await count('SELECT count(*)::int AS n FROM sim_core_account WHERE idempotency_key = $1', [coreIdempotencyKey])).toBe(1);
      expect(await count('SELECT count(*)::int AS n FROM sim_core_account', [])).toBe(1);
    });

    it('keeps the account on a payout failure, then pays once (scenarios "Payout failure then retry", "Destination fixed at submission")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const { disbursementIdempotencyKey } = await bookingOf(id);
      sim().set('disbursement', 'OUTAGE');
      const first = await flow.approve(id).expect(200);
      expect(first.body).toMatchObject({ applicationStatus: 'BOOKED', payout: null });
      expect(first.body.accountNumber).toMatch(/^LN-2026-/);
      expect(first.body.lastError).toMatch(/Disbursement unavailable/);
      expect(await count('SELECT count(*)::int AS n FROM loan_account WHERE application_id = $1', [id])).toBe(1);
      sim().reset();
      // The payout destination was fixed at submission; a later change on the applicant does not move the money.
      await ds.query(`UPDATE applicant SET disbursement_account = 'Synthetic Savings ••0000' WHERE full_name = 'Maria Santos'`);
      const retry = await flow.retry(id, flow.tokens.ella).expect(200);
      expect(retry.body.payout.destination).toBe('Synthetic Savings ••4410'); // resetApplications restores the account
      expect(retry.body).toMatchObject({ applicationStatus: 'DISBURSED', accountNumber: first.body.accountNumber });
      expect(await count('SELECT count(*)::int AS n FROM sim_payout WHERE idempotency_key = $1', [disbursementIdempotencyKey])).toBe(1);
      expect(await count('SELECT count(*)::int AS n FROM loan_account WHERE application_id = $1', [id])).toBe(1);
    });

    it('is refused outside a failed booking (scenario "Retry outside a failed booking")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const res = await flow.retry(id);
      expectProblem(res, 409);
      expect(res.body.detail).toMatch(/is BOOKING_PENDING_CHECK; retrying a booking is only possible when it is BOOKING_FAILED or BOOKED/);
      await flow.approve(id).expect(200);
      expectProblem(await flow.retry(id), 409);
    });

    it('lets exactly one of two concurrent retries through (scenario "Concurrent retries")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const keys = await bookingOf(id);
      sim().set('core-banking', 'OUTAGE');
      await flow.approve(id).expect(200);
      sim().reset();
      const results = await Promise.all([flow.retry(id), flow.retry(id, flow.tokens.ella)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await count('SELECT count(*)::int AS n FROM sim_core_account WHERE idempotency_key = $1', [keys.coreIdempotencyKey])).toBe(1);
      expect(await count('SELECT count(*)::int AS n FROM sim_payout WHERE idempotency_key = $1', [keys.disbursementIdempotencyKey])).toBe(1);
    });

    it('denies officer, approver and compliance (scenario "Role not allowed to retry")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      sim().set('core-banking', 'OUTAGE');
      await flow.approve(id).expect(200);
      for (const u of ['paolo.tan', 'rina.aquino', 'diane.yu']) expectProblem(await flow.retry(id, await tokenFor(app, u)), 403);
      expect(await status(id)).toBe('BOOKING_FAILED');
    });

    it('validates ids on every booking action (scenario "Unknown or malformed id on booking actions")', async () => {
      for (const action of ['booking', 'booking/approve', 'booking/retry']) {
        const token = action === 'booking/approve' ? flow.tokens.ella : flow.tokens.marco;
        expectProblem(await flow.post(`/applications/${UNKNOWN}/${action}`, token), 404);
        expectProblem(await flow.post(`/applications/nope/${action}`, token), 400);
      }
      expectProblem(await flow.get(`/applications/${UNKNOWN}/booking`, flow.tokens.marco), 404);
      expectProblem(await flow.get('/applications/nope/booking', flow.tokens.marco), 400);
    });

    it('requires sign-in on every booking endpoint (scenario "Booking actions require sign-in")', async () => {
      const id = await flow.f1Approved(ids);
      for (const action of ['booking', 'booking/approve', 'booking/retry']) {
        expectProblem(await request(http).post(`/applications/${id}/${action}`), 401);
      }
      expectProblem(await request(http).get(`/applications/${id}/booking`), 401);
      expectProblem(await request(http).get('/loan-accounts/LN-2026-1201'), 401);
    });
  });

  describe('activity (task 5.5)', () => {
    it('records the F1 booking (scenario "F1 booking activity")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      await flow.approve(id).expect(200);
      const steps = (await activity(id)).slice(-4).map((e: { action: string; actor: { displayName: string }; fromStatus: string; toStatus: string }) =>
        [e.action, e.actor.displayName, e.fromStatus, e.toStatus]);
      expect(steps).toEqual([
        ['BOOKING_SUBMITTED', 'Marco Bautista', 'DOCUMENTS_SIGNED', 'BOOKING_PENDING_CHECK'],
        ['BOOKING_APPROVED', 'Ella Reyes', 'BOOKING_PENDING_CHECK', 'DISBURSED'],
        ['LOAN_ACCOUNT_CREATED', 'SYSTEM', null, null],
        ['FUNDS_DISBURSED', 'SYSTEM', null, null],
      ]);
    });

    it('records the failure and the retry (scenario "Failure and retry activity")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      sim().set('core-banking', 'OUTAGE');
      await flow.approve(id).expect(200);
      sim().reset();
      await flow.retry(id).expect(200);
      const steps = (await activity(id)).slice(-5).map((e: { action: string; actor: { displayName: string }; fromStatus: string; toStatus: string }) =>
        [e.action, e.actor.displayName, e.fromStatus, e.toStatus]);
      expect(steps).toEqual([
        ['BOOKING_APPROVED', 'Ella Reyes', 'BOOKING_PENDING_CHECK', 'BOOKING_FAILED'],
        ['BOOKING_FAILED', 'SYSTEM', null, null],
        ['BOOKING_RETRIED', 'Marco Bautista', 'BOOKING_FAILED', 'DISBURSED'],
        ['LOAN_ACCOUNT_CREATED', 'SYSTEM', null, null],
        ['FUNDS_DISBURSED', 'SYSTEM', null, null],
      ]);
      const failed = (await activity(id)).find((e: { action: string }) => e.action === 'BOOKING_FAILED');
      expect(failed.detail.error).toMatch(/Core banking unavailable/);
    });
  });

  describe('duplicate protection (task 5.6)', () => {
    it('blocks while signed or booking (scenario "Booking in progress still blocks")', async () => {
      const capture = () => request(http).post('/applications').set(auth(flow.tokens.officer)).send(applicationBody(ids['Maria Santos']));
      const id = await flow.signed(await flow.f1Approved(ids));
      expectProblem(await capture(), 409); // DOCUMENTS_SIGNED
      await flow.submit(id).expect(201);
      expectProblem(await capture(), 409); // BOOKING_PENDING_CHECK
      sim().set('core-banking', 'OUTAGE');
      await flow.approve(id).expect(200);
      expectProblem(await capture(), 409); // BOOKING_FAILED
      sim().reset();
      sim().set('disbursement', 'OUTAGE');
      await flow.retry(id).expect(200);
      expect(await status(id)).toBe('BOOKED');
      expectProblem(await capture(), 409); // BOOKED
    });

    it('lets a disbursed borrower apply again (scenario "Disbursed application does not block")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      await flow.approve(id).expect(200);
      await request(http).post('/applications').set(auth(flow.tokens.officer)).send(applicationBody(ids['Maria Santos'])).expect(201);
    });
  });

  describe('reads (task 6.1)', () => {
    it('returns the booking and the account to compliance (scenario "Read the booking and the account")', async () => {
      const id = await flow.submitted(await flow.f1Approved(ids));
      const done = (await flow.approve(id).expect(200)).body;
      const diane = await tokenFor(app, 'diane.yu');
      const booking = (await flow.get(`/applications/${id}/booking`, diane).expect(200)).body;
      expect(booking).toMatchObject({ accountNumber: done.accountNumber, attempts: 1, checkerId: expect.any(String), payout: { simulated: true } });
      const account = (await flow.get(`/loan-accounts/${done.accountNumber}`, diane).expect(200)).body;
      expect(account).toMatchObject({ borrowerName: 'Maria Santos', disbursementAccount: 'Synthetic Savings ••4410', reconciled: true });
      expect(account.instalments).toHaveLength(24);
    });

    it('returns 404 when nothing is booked (scenario "Nothing booked yet")', async () => {
      const id = await flow.signed(await flow.f1Approved(ids));
      const res = await flow.get(`/applications/${id}/booking`, flow.tokens.marco);
      expectProblem(res, 404);
      expect(res.body.detail).toBe('This application has no booking yet.');
      expectProblem(await flow.get('/loan-accounts/LN-2026-9999', flow.tokens.marco), 404);
    });

    it('rejects a malformed account number', async () => {
      expectProblem(await flow.get('/loan-accounts/ACC-1', flow.tokens.marco), 400);
    });
  });
});
