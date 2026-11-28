import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ReviewService } from '../src/review/review.service';
import { StaffUser } from '../src/database/entities';
import { createTestApp } from './app-factory';
import { auth, expectProblem, resetApplications, tokenFor } from './helpers';
import { F2, removeTestUsers, setup, testUser } from './review-helpers';

const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const ACK = { action: 'APPROVE', overrideAcknowledged: true };

describe('credit approval (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;
  let officer: string;
  let rina: string;
  let ids: Record<string, string>;
  let f2: F2;

  const status = async (id: string) => (await ds.query('SELECT status FROM loan_application WHERE id = $1', [id]))[0].status;
  const decisions = async (id: string) =>
    Number((await ds.query('SELECT count(*)::int AS n FROM approval_decision WHERE application_id = $1', [id]))[0].n);
  const activity = async (id: string) => (await request(http).get(`/applications/${id}/activity`).set(auth(officer)).expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    ds = app.get(DataSource);
    officer = await tokenFor(app, 'paolo.tan');
    rina = await tokenFor(app, 'rina.aquino');
    ids = await setup(ds);
    f2 = new F2(http, officer);
  });
  beforeEach(() => resetApplications(ds));
  afterAll(async () => {
    await resetApplications(ds);
    await removeTestUsers(ds);
    await app.close();
  });

  describe('approver decision (task 5.1)', () => {
    it('approves the F2 counter-offer (scenario "Rina approves the F2 counter-offer")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      const res = await f2.decide(id, ACK, rina).expect(201);
      expect(res.body).toMatchObject({
        action: 'APPROVE', overrideAcknowledged: true, secondApprovalOfOverride: true, applicationStatus: 'APPROVED',
        approvedTerms: { amountCentavos: '12000000', tenorMonths: 36, monthlyRatePct: '1.6', interestCentavos: '6912000', totalRepayableCentavos: '18912000' },
      });
      expect(await status(id)).toBe('APPROVED');
    });

    it('declines with a reason (scenario "Approver declines")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      const res = await f2.decide(id, { action: 'DECLINE', declineReason: 'D01' }, rina).expect(201);
      expect(res.body).toMatchObject({ action: 'DECLINE', declineReason: 'D01', approvedTerms: null, applicationStatus: 'DECLINED' });
      expect(await status(id)).toBe('DECLINED');
    });

    it('confirms a recommended decline and refuses to approve it (scenario "Approver confirms a recommended decline")', async () => {
      const id = await f2.pending(ids['Joel Reyes'], { action: 'DECLINE', declineReason: 'D02', rationale: 'Repayments too high for the income.' } as never);
      const approve = await f2.decide(id, ACK, rina);
      expectProblem(approve, 409);
      expect(approve.body.detail).toBe('The officer recommended a decline; confirm the decline or return the application.');
      await f2.decide(id, { action: 'DECLINE', declineReason: 'D02' }, rina).expect(201);
      expect(await status(id)).toBe('DECLINED');
    });

    it('returns to the officer, who can recommend again (scenario "Return to the officer")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      const res = await f2.decide(id, { action: 'RETURN', note: 'Please check the statements again.' }, rina).expect(201);
      expect(res.body).toMatchObject({ action: 'RETURN', note: 'Please check the statements again.', applicationStatus: 'REFERRED' });
      await f2.recommend(id, f2.counterOffer('15000000', 36, 'O03')).expect(201);
      expect(await status(id)).toBe('PENDING_APPROVAL');
    });

    it('validates the input (scenario "Invalid approver input")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      const fields = (r: request.Response) => (r.body.errors as Array<{ field: string }>).map((e) => e.field);
      expect(fields(await f2.decide(id, { action: 'DECLINE' }, rina).expect(400))).toEqual(['declineReason']);
      expect(fields(await f2.decide(id, { action: 'RETURN' }, rina).expect(400))).toEqual(['note']);
      expect(fields(await f2.decide(id, { action: 'MAYBE' }, rina).expect(400))).toEqual(['action']);
      expect(await decisions(id)).toBe(0);
    });

    it('returns 404 and 400 for unknown and malformed ids (scenario "Unknown or malformed application id")', async () => {
      expectProblem(await f2.decide(UNKNOWN, ACK, rina), 404);
      expectProblem(await f2.decide('nope', ACK, rina), 400);
    });

    it('is refused outside pending approval (scenario "Decision outside pending approval")', async () => {
      const referred = await f2.reviewed(ids['Joel Reyes']);
      const res = await f2.decide(referred, ACK, rina);
      expectProblem(res, 409);
      expect(res.body.detail).toMatch(/is REFERRED; an approver decision is only possible when it is PENDING_APPROVAL/);
      const approved = await f2.capture(ids['Maria Santos'], '15000000', 24);
      expectProblem(await f2.decide(approved, ACK, rina), 409);
      expect(await decisions(referred)).toBe(0);
    });

    it('denies every other role (scenario "Role not allowed to decide")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      for (const u of ['paolo.tan', 'marco.bautista', 'ella.reyes', 'diane.yu']) expectProblem(await f2.decide(id, ACK, await tokenFor(app, u)), 403);
      expectProblem(await f2.decide(id, ACK, ''), 401);
      expect(await status(id)).toBe('PENDING_APPROVAL');
    });
  });

  describe('locking and the latest recommendation (task 4.0)', () => {
    it('approves the latest recommendation after a return (scenario "Approval uses the latest recommendation")', async () => {
      const id = await f2.pending(ids['Joel Reyes'], f2.counterOffer('15000000', 36, 'O03'));
      await f2.decide(id, { action: 'RETURN', note: 'Lower the amount.' }, rina).expect(201);
      await f2.recommend(id, f2.counterOffer('12000000')).expect(201);
      const res = await f2.decide(id, ACK, rina).expect(201);
      expect(res.body.approvedTerms.amountCentavos).toBe('12000000');
    });

    it('lets exactly one of two concurrent decisions through (scenario "Concurrent approver decisions")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      const results = await Promise.all([f2.decide(id, ACK, rina), f2.decide(id, { action: 'RETURN', note: 'Check again.' }, rina)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await decisions(id)).toBe(1);
    });
  });

  describe('controls (task 5.2)', () => {
    it('blocks the recommender from approving (scenario "Recommender cannot approve their own recommendation")', async () => {
      const testOfficerId = await testUser(ds, 'test.maker', 'LOAN_OFFICER');
      const maker = await tokenFor(app, 'test.maker');
      const id = await f2.pending(ids['Joel Reyes'], f2.counterOffer(), maker);
      await ds.query(`UPDATE staff_user SET role = 'APPROVER', authority_limit_centavos = 100000000, approvable_grades = '{A,B,C}' WHERE id = $1`, [testOfficerId]);
      const res = await f2.decide(id, ACK, maker);
      expectProblem(res, 403);
      expect(res.body.detail).toBe('You recommended this application; a different approver must decide it.');
      expect(await status(id)).toBe('PENDING_APPROVAL');
    });

    it('re-checks the approver under the lock (scenario "Approver changed while the decision waited")', async () => {
      const approverId = await testUser(ds, 'test.stale', 'APPROVER', '100000000', ['A', 'B', 'C']);
      const staleUser = await ds.getRepository(StaffUser).findOneByOrFail({ id: approverId }); // as the guard saw it
      const id = await f2.pending(ids['Joel Reyes']);
      const service = app.get(ReviewService);

      await ds.query(`UPDATE staff_user SET role = 'LOAN_OFFICER' WHERE id = $1`, [approverId]);
      await expect(service.decide(id, { action: 'APPROVE', overrideAcknowledged: true }, staleUser)).rejects.toMatchObject({
        status: 403, message: 'Your role (LOAN_OFFICER) is not permitted to perform this action.',
      });
      await ds.query(`UPDATE staff_user SET role = 'APPROVER', is_active = false WHERE id = $1`, [approverId]);
      await expect(service.decide(id, { action: 'RETURN', note: 'Check again.' }, staleUser)).rejects.toMatchObject({ status: 401 });
      expect(await status(id)).toBe('PENDING_APPROVAL');
      expect(await decisions(id)).toBe(0);

      // Officer side: a recommending officer whose role changed is stopped the same way.
      const officerId = await testUser(ds, 'test.stale.officer', 'LOAN_OFFICER');
      const staleOfficer = await ds.getRepository(StaffUser).findOneByOrFail({ id: officerId });
      const referred = await f2.reviewed(ids['Liza Navarro']);
      await ds.query(`UPDATE staff_user SET role = 'COMPLIANCE' WHERE id = $1`, [officerId]);
      await expect(service.recommend(referred, f2.counterOffer() as never, staleOfficer)).rejects.toMatchObject({ status: 403 });
      expect(await status(referred)).toBe('REFERRED');
    });

    it('blocks an amount above the approver limit (scenario "Amount above the approver\'s limit")', async () => {
      await testUser(ds, 'test.small', 'APPROVER', '10000000', ['A', 'B', 'C']);
      const id = await f2.pending(ids['Joel Reyes']);
      const res = await f2.decide(id, ACK, await tokenFor(app, 'test.small'));
      expectProblem(res, 403);
      expect(res.body.detail).toBe('This approval is above your authority (₱100,000.00, grades A–C).');
      expect(await status(id)).toBe('PENDING_APPROVAL');
    });

    it('blocks a grade outside the approver grades (scenario "Grade outside the approver\'s grades")', async () => {
      // A grade-D referral (AML unavailable, score below 600): inserted directly as the engine would record it.
      const [{ id: staffId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'paolo.tan'`);
      const [{ id }] = await ds.query(
        `INSERT INTO loan_application (reference, applicant_id, product_code, product_config_version, amount_centavos, tenor_months,
           status, created_by, consent_credit_check, consent_data_processing, consent_terms, terms_version, consent_captured_at, channel)
         VALUES ('APP-9001', $1, 'PL', 'v6', 10000000, 24, 'REFERRED', $2, true, true, true, 'v3.2', now(), 'BACKOFFICE') RETURNING id`,
        [ids['Nico Villareal'], staffId],
      );
      await ds.query(
        `INSERT INTO decision_record (application_id, outcome, score, grade, pd, metrics, rule_set_version, scorecard_version, inputs, rule_results, referral_triggers, reason_codes)
         VALUES ($1, 'REFER', 590, 'D', '3.4', '{}', 'v4', 'PL-Score 3.2', '{}', '[]', '["R08"]', '{R08,R10}')`,
        [id],
      );
      await f2.recommend(id, { action: 'APPROVE', rationale: 'AML cleared manually since the outage.' }).expect(201);
      const res = await f2.decide(id, { action: 'APPROVE' }, rina);
      expectProblem(res, 403);
      expect(res.body.detail).toBe('This approval is above your authority (₱1,000,000.00, grades A–C).');
    });

    it('lets a lower-authority approver decline (scenario "Decline is not limited by authority")', async () => {
      await testUser(ds, 'test.small', 'APPROVER', '10000000', ['A', 'B', 'C']);
      const id = await f2.pending(ids['Joel Reyes']);
      await f2.decide(id, { action: 'DECLINE', declineReason: 'D01' }, await tokenFor(app, 'test.small')).expect(201);
      expect(await status(id)).toBe('DECLINED');
    });

    it('requires the second-approval acknowledgement (scenario "Above-threshold override without acknowledgement")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      const res = await f2.decide(id, { action: 'APPROVE' }, rina);
      expectProblem(res, 400);
      expect(res.body.errors).toEqual([{
        field: 'overrideAcknowledged',
        message: 'This recommendation overrides the requested terms by ₱50,000 or more; confirm that your approval is the required second approval.',
      }]);
      expect(await status(id)).toBe('PENDING_APPROVAL');
    });

    it('approves a below-threshold override without it (scenario "Below-threshold override approves without acknowledgement")', async () => {
      const id = await f2.pending(ids['Joel Reyes'], f2.counterOffer('16000000', 36, 'O03'));
      const res = await f2.decide(id, { action: 'APPROVE' }, rina).expect(201);
      expect(res.body).toMatchObject({ overrideAcknowledged: false, secondApprovalOfOverride: false, applicationStatus: 'APPROVED' });
    });
  });

  describe('activity (task 5.3)', () => {
    it('records the approval (scenario "Approval activity")', async () => {
      const id = await f2.pending(ids['Joel Reyes']);
      await f2.decide(id, ACK, rina).expect(201);
      const last = (await activity(id)).at(-1);
      expect(last).toMatchObject({
        action: 'APPLICATION_APPROVED', actor: { displayName: 'Rina Aquino' }, actorRole: 'APPROVER', fromStatus: 'PENDING_APPROVAL', toStatus: 'APPROVED',
        detail: { secondApprovalOfOverride: true, approvedTerms: { amountCentavos: '12000000', totalRepayableCentavos: '18912000' } },
      });
    });

    it('records declines and returns (scenario "Decline and return activity")', async () => {
      const declined = await f2.pending(ids['Joel Reyes']);
      await f2.decide(declined, { action: 'DECLINE', declineReason: 'D01' }, rina).expect(201);
      expect((await activity(declined)).at(-1)).toMatchObject({
        action: 'APPLICATION_DECLINED', actorRole: 'APPROVER', fromStatus: 'PENDING_APPROVAL', toStatus: 'DECLINED', detail: { declineReason: 'D01' },
      });
      const returned = await f2.pending(ids['Liza Navarro']);
      await f2.decide(returned, { action: 'RETURN', note: 'Verify employment.' }, rina).expect(201);
      expect((await activity(returned)).at(-1)).toMatchObject({
        action: 'RETURNED_TO_OFFICER', actor: { displayName: 'Rina Aquino' }, actorRole: 'APPROVER', fromStatus: 'PENDING_APPROVAL', toStatus: 'REFERRED',
        detail: { note: 'Verify employment.' },
      });
    });
  });
});
