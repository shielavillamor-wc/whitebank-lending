import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SimulatorControl } from '../src/simulators/simulator-control.service';
import { createTestApp } from './app-factory';
import { applicationBody, auth, expectProblem, resetApplications, tokenFor } from './helpers';
import { F2, setup } from './review-helpers';

const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const OTHERS = ['rina.aquino', 'marco.bautista', 'ella.reyes', 'diane.yu'];

describe('referral review (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;
  let officer: string;
  let ids: Record<string, string>;
  let f2: F2;

  const fields = (res: request.Response) => (res.body.errors as Array<{ field: string }>).map((e) => e.field);
  const status = async (id: string) => (await ds.query('SELECT status FROM loan_application WHERE id = $1', [id]))[0].status;
  const verifiedIncome = async (name: string) =>
    (await ds.query('SELECT verified_income_centavos AS v FROM applicant WHERE full_name = $1', [name]))[0].v;

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    ds = app.get(DataSource);
    officer = await tokenFor(app, 'paolo.tan');
    ids = await setup(ds);
    f2 = new F2(http, officer);
  });
  beforeEach(async () => {
    app.get(SimulatorControl).reset();
    await resetApplications(ds);
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  describe('information request (task 4.1)', () => {
    it('requests bank statements for F2 (scenario "Officer requests bank statements for F2")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      const res = await f2.requestInfo(id).expect(201);
      expect(res.body).toMatchObject({ items: ['BANK_STATEMENTS_3M'], dueDate: '2026-12-01', status: 'OPEN', applicationStatus: 'INFO_REQUESTED' });
      expect(await status(id)).toBe('INFO_REQUESTED');
    });

    it('requires at least one item (scenario "No items requested")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      const res = await f2.requestInfo(id, { items: [], dueInDays: 3 });
      expectProblem(res, 400);
      expect(res.body.errors).toEqual([{ field: 'items', message: 'Pick at least one item to request.' }]);
    });

    it('rejects an unknown item or due period (scenario "Invalid item or due period")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      expect(fields(await f2.requestInfo(id, { items: ['PASSPORT'], dueInDays: 3 }).expect(400))).toEqual(['items']);
      expect(fields(await f2.requestInfo(id, { items: ['BANK_STATEMENTS_3M'], dueInDays: 4 }).expect(400))).toEqual(['dueInDays']);
      expect(await status(id)).toBe('REFERRED');
    });

    it('is refused outside review (scenario "Information request outside review")', async () => {
      const id = await f2.capture(ids['Maria Santos'], '15000000', 24);
      const res = await f2.requestInfo(id);
      expectProblem(res, 409);
      expect(res.body.detail).toMatch(/is APPROVED; requesting information is only possible when it is REFERRED/);
      const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM info_request');
      expect(n).toBe(0);
    });

    it('denies every other role (scenario "Role not allowed to request information")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      for (const u of OTHERS) expectProblem(await f2.requestInfo(id, undefined, await tokenFor(app, u)), 403);
    });

    it('returns 404 and 400 for unknown and malformed ids (scenario "Review action on an unknown or malformed application id")', async () => {
      expectProblem(await f2.requestInfo(UNKNOWN), 404);
      expectProblem(await f2.requestInfo('nope'), 400);
      expectProblem(await f2.recommend(UNKNOWN, f2.counterOffer()), 404);
      expectProblem(await f2.recommend('nope', f2.counterOffer()), 400);
      expectProblem(await f2.upload(UNKNOWN, UNKNOWN), 404);
      expectProblem(await f2.upload('nope', UNKNOWN), 400);
    });
  });

  describe('simulated upload (task 4.2)', () => {
    it('sets the verified income from the analysis (scenario "F2 upload sets the verified income")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      const req = await f2.requestInfo(id).expect(201);
      const res = await f2.upload(id, req.body.id).expect(200);
      expect(res.body).toMatchObject({
        status: 'FULFILLED', applicationStatus: 'REFERRED',
        analysis: { available: true, provider: 'SimStatements', simulated: true, averageSalaryCreditCentavos: '5480000' },
      });
      expect(await verifiedIncome('Joel Reyes')).toBe('5480000');
      expect(await status(id)).toBe('REFERRED');
    });

    it('keeps the income when the analysis is unavailable (scenario "Statement analysis unavailable")', async () => {
      app.get(SimulatorControl).set('statement-analysis', 'OUTAGE');
      const id = await f2.capture(ids['Joel Reyes']);
      const req = await f2.requestInfo(id).expect(201);
      const res = await f2.upload(id, req.body.id).expect(200);
      expect(res.body).toMatchObject({ status: 'FULFILLED', analysis: { available: false, reason: 'OUTAGE' } });
      expect(await verifiedIncome('Joel Reyes')).toBeNull();
      expect(await status(id)).toBe('REFERRED');
      const activity = await request(http).get(`/applications/${id}/activity`).set(auth(officer)).expect(200);
      const analysed = activity.body.find((e: { action: string }) => e.action === 'STATEMENT_ANALYSED');
      expect(analysed.detail.analysis.available).toBe(false);
    });

    it('refuses a fulfilled, unknown or foreign request (scenario "Upload for a request that is not open")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      const req = await f2.requestInfo(id).expect(201);
      await f2.upload(id, req.body.id).expect(200);
      expectProblem(await f2.upload(id, req.body.id), 409);
      expectProblem(await f2.upload(id, UNKNOWN), 404);
      const other = await f2.capture(ids['Liza Navarro'], '20000000', 24);
      const otherReq = await f2.requestInfo(other).expect(201);
      expectProblem(await f2.upload(id, otherReq.body.id), 404);
    });

    it('denies every other role (scenario "Role not allowed to simulate the upload")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      const req = await f2.requestInfo(id).expect(201);
      for (const u of OTHERS) expectProblem(await f2.upload(id, req.body.id, await tokenFor(app, u)), 403);
      const [{ status: s }] = await ds.query('SELECT status FROM info_request WHERE id = $1', [req.body.id]);
      expect(s).toBe('OPEN');
    });

    it('records the simulated borrower as actor (scenario "Simulated borrower actor")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      const activity = await request(http).get(`/applications/${id}/activity`).set(auth(officer)).expect(200);
      const upload = activity.body.find((e: { action: string }) => e.action === 'BORROWER_DOCUMENTS_UPLOADED');
      expect(upload).toMatchObject({ actor: { id: null, displayName: 'Borrower (SIMULATED)' }, actorRole: 'BORROWER', detail: { simulated: true } });
    });
  });

  describe('recommendation (task 4.3)', () => {
    it('prices the F2 counter-offer (scenarios "F2 counter-offer", "Above-threshold override")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      const res = await f2.recommend(id, f2.counterOffer()).expect(201);
      expect(res.body).toMatchObject({
        action: 'COUNTER_OFFER', amountCentavos: '12000000', tenorMonths: 36, monthlyRatePct: '1.6',
        interestCentavos: '6912000', totalRepayableCentavos: '18912000', dtiAfterLoan: '0.2054',
        override: true, overrideLevel: 'ABOVE', overrideReason: 'O06', applicationStatus: 'PENDING_APPROVAL',
      });
      expect(await status(id)).toBe('PENDING_APPROVAL');
    });

    it('uses the updated verified income (scenario "Affordability uses the updated verified income")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      expect((await f2.recommend(id, f2.counterOffer()).expect(201)).body.dtiAfterLoan).toBe('0.2054');
      // Without the analysis the declared income ₱56,000 is used.
      await resetApplications(ds);
      const plain = await f2.capture(ids['Joel Reyes']);
      expect((await f2.recommend(plain, f2.counterOffer()).expect(201)).body.dtiAfterLoan).toBe('0.2010');
    });

    it('classifies smaller changes as BELOW (scenario "Below-threshold override")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      expect((await f2.recommend(id, f2.counterOffer('16000000', 36, 'O03')).expect(201)).body.overrideLevel).toBe('BELOW');
    });

    it('rejects terms outside the product limits (scenario "Counter-offer outside product limits")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      const low = await f2.recommend(id, f2.counterOffer('1000000'));
      expectProblem(low, 400);
      expect(low.body.errors).toEqual([{ field: 'amountCentavos', message: 'Amount must be between ₱20,000.00 and ₱500,000.00.' }]);
      const long = await f2.recommend(id, f2.counterOffer('12000000', 48));
      expect(long.body.errors).toEqual([{ field: 'tenorMonths', message: 'Tenor must be 6 to 36 months.' }]);
      expect(await status(id)).toBe('REFERRED');
    });

    it('requires a rationale and a decline reason (scenario "Missing rationale or decline reason")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      const { rationale: _r, ...noRationale } = f2.counterOffer();
      expect(fields(await f2.recommend(id, noRationale).expect(400))).toEqual(['rationale']);
      expect(fields(await f2.recommend(id, { ...f2.counterOffer(), rationale: 'too short' }).expect(400))).toEqual(['rationale']);
      expect(fields(await f2.recommend(id, { action: 'DECLINE', rationale: 'Cannot verify the income.' }).expect(400))).toEqual(['declineReason']);
    });

    it('rejects malformed amounts (scenario "Malformed counter-offer amount")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      for (const amount of ['120000.50', 12000000]) {
        expect(fields(await f2.recommend(id, { ...f2.counterOffer(), amountCentavos: amount }).expect(400))).toEqual(['amountCentavos']);
      }
    });

    it('rejects unknown reason codes (scenario "Invalid reason code")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      expect(fields(await f2.recommend(id, f2.counterOffer('12000000', 36, 'O07')).expect(400))).toEqual(['overrideReason']);
      expect(fields(await f2.recommend(id, { action: 'DECLINE', declineReason: 'D09', rationale: 'Cannot verify the income.' }).expect(400))).toEqual(['declineReason']);
    });

    it('requires an override reason (scenario "Override without a reason")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      expect(fields(await f2.recommend(id, f2.counterOffer('12000000', 36, null)).expect(400))).toEqual(['overrideReason']);
    });

    it('treats the requested terms as no override (scenario "Not an override")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      expect(fields(await f2.recommend(id, { action: 'APPROVE', overrideReason: 'O01', rationale: 'Statements confirm the income.' }).expect(400))).toEqual(['overrideReason']);
      const res = await f2.recommend(id, { action: 'APPROVE', rationale: 'Statements confirm the income.' }).expect(201);
      expect(res.body).toMatchObject({ override: false, overrideLevel: 'NONE', overrideReason: null, amountCentavos: '20000000', tenorMonths: 36 });
    });

    it('treats a decline as an ABOVE override (scenario "Decline is an above-threshold override")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      const decline = { action: 'DECLINE', declineReason: 'D02', rationale: 'Repayments too high for the income.' };
      expect(fields(await f2.recommend(id, { ...decline, overrideReason: 'O06' }).expect(400))).toEqual(['overrideReason']);
      const res = await f2.recommend(id, decline).expect(201);
      expect(res.body).toMatchObject({ override: true, overrideLevel: 'ABOVE', overrideReason: null, amountCentavos: null, dtiAfterLoan: null });
    });

    it('allows only a decline on an unscored referral (scenario "Unscored referral cannot be recommended for approval")', async () => {
      app.get(SimulatorControl).set('credit-bureau', 'OUTAGE');
      const id = await f2.capture(ids['Maria Santos'], '15000000', 24);
      app.get(SimulatorControl).reset();
      expect(await status(id)).toBe('REFERRED');
      for (const body of [{ action: 'APPROVE', rationale: 'Good customer for many years.' }, f2.counterOffer('10000000', 24, 'O06')]) {
        const res = await f2.recommend(id, body);
        expectProblem(res, 409);
        expect(res.body.detail).toMatch(/no credit grade because it was not scored/);
      }
      await f2.recommend(id, { action: 'DECLINE', declineReason: 'D03', rationale: 'Credit history could not be checked.' }).expect(201);
    });

    it('is refused outside review (scenario "Recommendation outside review")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      await f2.requestInfo(id).expect(201);
      expectProblem(await f2.recommend(id, f2.counterOffer()), 409);
      const pending = await f2.pending(ids['Liza Navarro']);
      const res = await f2.recommend(pending, f2.counterOffer());
      expectProblem(res, 409);
      expect(res.body.detail).toMatch(/is PENDING_APPROVAL/);
    });

    it('denies approver and compliance (scenario "Role not allowed to recommend")', async () => {
      const id = await f2.reviewed(ids['Joel Reyes']);
      for (const u of ['rina.aquino', 'diane.yu']) expectProblem(await f2.recommend(id, f2.counterOffer(), await tokenFor(app, u)), 403);
    });
  });

  describe('duplicate protection (task 4.4)', () => {
    it('blocks a second application while one is in review (scenario "Application in review still blocks")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      await f2.requestInfo(id).expect(201);
      expectProblem(await request(http).post('/applications').set(auth(officer)).send(applicationBody(ids['Joel Reyes'], '20000000', 36)), 409);
      await resetApplications(ds);
      await f2.pending(ids['Joel Reyes']);
      expectProblem(await request(http).post('/applications').set(auth(officer)).send(applicationBody(ids['Joel Reyes'], '20000000', 36)), 409);
      const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM loan_application');
      expect(n).toBe(1);
    });
  });

  describe('review history and codes (task 6.1)', () => {
    it('lists codes to every role (scenario "Review codes")', async () => {
      const res = await request(http).get('/review-codes').set(auth(await tokenFor(app, 'ella.reyes'))).expect(200);
      expect(res.body.infoItems).toHaveLength(3);
      expect(res.body.overrideReasons.map((r: { code: string }) => r.code)).toEqual(['O01', 'O02', 'O03', 'O04', 'O05', 'O06']);
      expect(res.body.declineReasons.map((r: { code: string }) => r.code)).toEqual(['D01', 'D02', 'D03']);
      expect(res.body.declineReasons[0]).toEqual({ code: 'D01', label: 'Insufficient verified income' });
    });

    it('returns the F2 history to compliance (scenario "Review history for F2")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      await f2.decide(id, { action: 'APPROVE', overrideAcknowledged: true }, await tokenFor(app, 'rina.aquino')).expect(201);
      const res = await request(http).get(`/applications/${id}/review`).set(auth(await tokenFor(app, 'diane.yu'))).expect(200);
      expect(res.body.infoRequests).toHaveLength(1);
      expect(res.body.infoRequests[0]).toMatchObject({ status: 'FULFILLED', analysis: { averageSalaryCreditCentavos: '5480000' } });
      expect(res.body.recommendations).toHaveLength(1);
      expect(res.body.approvalDecisions).toHaveLength(1);
      expect(res.body.approvalDecisions[0]).toMatchObject({ action: 'APPROVE', approvedTerms: { amountCentavos: '12000000' } });
    });

    it('denies loan operations (scenario "Loan operations cannot read the review")', async () => {
      const id = await f2.capture(ids['Joel Reyes']);
      for (const u of ['marco.bautista', 'ella.reyes']) {
        expectProblem(await request(http).get(`/applications/${id}/review`).set(auth(await tokenFor(app, u))), 403);
      }
    });

    it('hides applicant financials in the activity from loan operations (scenario "Loan operations sees no applicant financials in the activity")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      for (const u of ['marco.bautista', 'ella.reyes']) {
        const res = await request(http).get(`/applications/${id}/activity`).set(auth(await tokenFor(app, u))).expect(200);
        expect(res.text).not.toMatch(/5480000|averageSalaryCredit|recurringObligations|VerifiedIncome|dtiAfterLoan/);
        const analysed = res.body.find((e: { action: string }) => e.action === 'STATEMENT_ANALYSED');
        expect(analysed.detail).toEqual({ infoRequestId: expect.any(String), analysis: { available: true, provider: 'SimStatements', simulated: true } });
        const recommended = res.body.find((e: { action: string }) => e.action === 'RECOMMENDATION_SUBMITTED');
        expect(recommended.detail).toMatchObject({ amountCentavos: '12000000', overrideLevel: 'ABOVE' });
      }
      const full = await request(http).get(`/applications/${id}/activity`).set(auth(await tokenFor(app, 'diane.yu'))).expect(200);
      expect(full.text).toContain('"verifiedIncomeCentavos":"5480000"');
      expect(full.text).toContain('"dtiAfterLoan":"0.2054"');
    });

    it('requires sign-in and valid ids', async () => {
      expectProblem(await request(http).get('/review-codes'), 401);
      expectProblem(await request(http).get(`/applications/${UNKNOWN}/review`), 401);
      expectProblem(await request(http).get(`/applications/${UNKNOWN}/review`).set(auth(officer)), 404);
      expectProblem(await request(http).get('/applications/nope/review').set(auth(officer)), 400);
    });
  });

  describe('activity (task 5.3)', () => {
    it('records each review step in order (scenario "F2 review activity")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      const res = await request(http).get(`/applications/${id}/activity`).set(auth(officer)).expect(200);
      const steps = res.body.slice(2).map((e: { action: string; actor: { displayName: string }; actorRole: string; fromStatus: string; toStatus: string }) =>
        [e.action, e.actor.displayName, e.actorRole, e.fromStatus, e.toStatus]);
      expect(steps).toEqual([
        ['INFO_REQUESTED', 'Paolo Tan', 'LOAN_OFFICER', 'REFERRED', 'INFO_REQUESTED'],
        ['BORROWER_DOCUMENTS_UPLOADED', 'Borrower (SIMULATED)', 'BORROWER', 'INFO_REQUESTED', 'REFERRED'],
        ['STATEMENT_ANALYSED', 'SYSTEM', 'SYSTEM', null, null],
        ['RECOMMENDATION_SUBMITTED', 'Paolo Tan', 'LOAN_OFFICER', 'REFERRED', 'PENDING_APPROVAL'],
      ]);
      expect(res.body[5].detail).toMatchObject({ action: 'COUNTER_OFFER', overrideLevel: 'ABOVE', amountCentavos: '12000000' });
    });
  });
});
