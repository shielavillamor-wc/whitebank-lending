import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DecisionService } from '../src/applications/decision.service';
import { SimulatorControl } from '../src/simulators/simulator-control.service';
import { createTestApp } from './app-factory';
import { applicantIds, applicationBody, auth, expectProblem, resetApplications, tokenFor } from './helpers';

type Reason = { code: string; staffText: string };
const codes = (rs: Reason[]) => rs.map((r) => r.code);

describe('automated decisioning (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;
  let officer: string;
  let officerId: string;
  let ids: Record<string, string>;

  const capture = (name: string, amount = '15000000', tenor = 24) =>
    request(http).post('/applications').set(auth(officer)).send(applicationBody(ids[name], amount, tenor)).expect(201);
  const decisionOf = async (applicationId: string) =>
    (await request(http).get(`/applications/${applicationId}/decision`).set(auth(officer)).expect(200)).body;

  /** Inserts a SUBMITTED application directly, as if decisioning had crashed after capture. */
  async function stuckApplication(name: string, amount = 15_000_000, tenor = 24, status = 'SUBMITTED', version = 'v6'): Promise<string> {
    const [{ id }] = await ds.query(
      `INSERT INTO loan_application (reference, applicant_id, product_code, product_config_version, amount_centavos, tenor_months,
         status, created_by, consent_credit_check, consent_data_processing, consent_terms, terms_version, consent_captured_at, channel)
       VALUES ('APP-' || nextval('application_reference_seq'), $1, 'PL', $5, $2, $3, $6, $4, true, true, true, 'v3.2', now(), 'BACKOFFICE')
       RETURNING id`,
      [ids[name], amount, tenor, officerId, version, status],
    );
    await ds.query(
      `INSERT INTO case_activity (application_id, actor_id, actor_role, action, to_status) VALUES ($1, $2, 'LOAN_OFFICER', 'APPLICATION_SUBMITTED', 'SUBMITTED')`,
      [id, officerId],
    );
    return id;
  }

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    ds = app.get(DataSource);
    officer = await tokenFor(app, 'paolo.tan');
    [{ id: officerId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'paolo.tan'`);
    ids = await applicantIds(ds);
  });
  beforeEach(async () => {
    app.get(SimulatorControl).reset();
    await resetApplications(ds);
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  describe('decision service (task 5.1)', () => {
    it('decides a SUBMITTED F1 application: record, status change and SYSTEM activity', async () => {
      const id = await stuckApplication('Maria Santos');
      const record = await app.get(DecisionService).decideApplication(id);
      expect(record).toMatchObject({ applicationId: id, outcome: 'APPROVE', score: 746, grade: 'A', ruleSetVersion: 'v4' });
      const [{ status, version }] = await ds.query('SELECT status, version FROM loan_application WHERE id = $1', [id]);
      expect(status).toBe('APPROVED');
      expect(version).toBe(2);
      const activity = await ds.query('SELECT actor_id, actor_role, action, from_status, to_status FROM case_activity WHERE application_id = $1 ORDER BY id', [id]);
      expect(activity[1]).toEqual({ actor_id: null, actor_role: 'SYSTEM', action: 'DECISION_RECORDED', from_status: 'SUBMITTED', to_status: 'APPROVED' });
    });
  });

  describe('outcomes after capture (task 5.1b)', () => {
    it('auto-approves F1 with indicative terms (scenario "F1 auto-approve")', async () => {
      const app1 = await capture('Maria Santos');
      expect(app1.body.status).toBe('APPROVED');
      const d = await decisionOf(app1.body.id);
      expect(d).toMatchObject({ outcome: 'APPROVE', score: 746, grade: 'A', pd: '1.7', reasonCodes: [], referralTriggers: [] });
      expect(d.terms).toEqual({ monthlyRatePct: '1.2', interestCentavos: '4320000', totalRepayableCentavos: '19320000' });
    });

    it('refers F2 for a thin file in the referral band (scenario "F2 thin-file referral")', async () => {
      const res = await capture('Joel Reyes', '20000000', 36);
      expect(res.body.status).toBe('REFERRED');
      const d = await decisionOf(res.body.id);
      expect(d).toMatchObject({ outcome: 'REFER', score: 610, grade: 'C', pd: '3.2' });
      expect(codes(d.reasonCodes)).toEqual(['R01', 'R06']);
    });

    it('declines Ramon Cruz on sanctions without scoring (scenario "Sanctions knockout declines without scoring")', async () => {
      const res = await capture('Ramon Cruz', '5000000', 12);
      expect(res.body.status).toBe('DECLINED');
      const d = await decisionOf(res.body.id);
      expect(d).toMatchObject({ outcome: 'DECLINE', score: null, grade: null, pd: null });
      expect(codes(d.reasonCodes)).toEqual(['R09']);
      expect(d.ruleResults.find((r: { rule: string }) => r.rule === 'sanctions').result).toBe('FAIL');
    });

    it('refers Nico Villareal on DTI after the new loan (scenario "Debt-to-income above cap after the new loan")', async () => {
      const d = await decisionOf((await capture('Nico Villareal', '25000000', 24)).body.id);
      expect(d).toMatchObject({ outcome: 'REFER', score: 715, grade: 'B' });
      expect(codes(d.reasonCodes)).toEqual(['R02']);
      expect(d.metrics.dtiAfterLoan).toBe('0.4631');
    });

    it('refers Liza Navarro on income mismatch (scenario "Declared vs verified income mismatch")', async () => {
      const d = await decisionOf((await capture('Liza Navarro', '20000000', 24)).body.id);
      expect(d).toMatchObject({ outcome: 'REFER', score: 724 });
      expect(codes(d.reasonCodes)).toEqual(['R03']);
      expect(d.metrics.incomeMismatch).toBe('0.3281');
    });

    it('refers Maria at ₱350,000 (scenario "Amount above the auto-approval limit")', async () => {
      const d = await decisionOf((await capture('Maria Santos', '35000000', 24)).body.id);
      expect(d).toMatchObject({ outcome: 'REFER', score: 746 });
      expect(codes(d.reasonCodes)).toEqual(['R05']);
    });

    it('records terms on a referral and none on a knockout (scenario "Terms on a referral and none on a knockout")', async () => {
      const joel = await decisionOf((await capture('Joel Reyes', '20000000', 36)).body.id);
      const ramon = await decisionOf((await capture('Ramon Cruz', '5000000', 12)).body.id);
      expect(joel.terms).toMatchObject({ monthlyRatePct: '1.6', interestCentavos: '11520000' });
      expect(ramon.terms).toBeNull();
    });
  });

  describe('fail-safe routing (task 5.2)', () => {
    const setMode = (service: string, mode: string) => app.get(SimulatorControl).set(service as never, mode as never);

    it('refers on a bureau outage (scenario "Bureau outage routes to manual review")', async () => {
      setMode('credit-bureau', 'OUTAGE');
      const res = await capture('Maria Santos');
      expect(res.body.status).toBe('REFERRED');
      const d = await decisionOf(res.body.id);
      expect(codes(d.reasonCodes)).toEqual(['R07']);
      expect(d.score).toBeNull();
      expect(d.inputs.bureau).toMatchObject({ available: false, reason: 'OUTAGE' });
    });

    it('refers on a bureau timeout within the deadline (scenario "Bureau timeout routes to manual review")', async () => {
      setMode('credit-bureau', 'TIMEOUT');
      const started = Date.now();
      const res = await capture('Maria Santos');
      expect(Date.now() - started).toBeLessThan(200 + 1500); // PROVIDER_TIMEOUT_MS + margin
      const d = await decisionOf(res.body.id);
      expect(d.outcome).toBe('REFER');
      expect(codes(d.reasonCodes)).toContain('R07');
      expect(d.inputs.bureau.reason).toBe('TIMEOUT');
    });

    it('refers on an AML outage (scenario "AML outage routes to manual review")', async () => {
      setMode('aml-screening', 'OUTAGE');
      const d = await decisionOf((await capture('Maria Santos')).body.id);
      expect(d.outcome).toBe('REFER');
      expect(codes(d.reasonCodes)).toContain('R08');
    });

    it('still declines a knockout during a bureau outage (scenario "Knockout still applies during a bureau outage")', async () => {
      setMode('credit-bureau', 'OUTAGE');
      const d = await decisionOf((await capture('Ramon Cruz', '5000000', 12)).body.id);
      expect(d.outcome).toBe('DECLINE');
      expect(codes(d.reasonCodes)).toEqual(['R09']);
    });

    it('labels simulated inputs in every record (scenario "Simulated output is labelled in decision records")', async () => {
      const ok = await decisionOf((await capture('Joel Reyes', '20000000', 36)).body.id);
      setMode('aml-screening', 'TIMEOUT');
      const down = await decisionOf((await capture('Maria Santos')).body.id);
      for (const d of [ok, down]) {
        expect(d.inputs.bureau).toMatchObject({ simulated: true, provider: 'SimBureau' });
        expect(d.inputs.aml).toMatchObject({ simulated: true, provider: 'SimAML' });
      }
    });
  });

  describe('decision retry (task 5.3)', () => {
    const retry = (id: string, token = officer) => request(http).post(`/applications/${id}/decision`).set(auth(token));

    it('decides a stuck application (scenario "Retry decides a stuck application")', async () => {
      const id = await stuckApplication('Joel Reyes', 20_000_000, 36);
      const res = await retry(id).expect(200);
      expect(res.body).toMatchObject({ applicationId: id, outcome: 'REFER', score: 610 });
      const view = await request(http).get(`/applications/${id}`).set(auth(officer)).expect(200);
      expect(view.body.status).toBe('REFERRED');
      const activity = await request(http).get(`/applications/${id}/activity`).set(auth(officer)).expect(200);
      const decided = activity.body.find((e: { action: string }) => e.action === 'DECISION_RECORDED');
      expect(decided).toMatchObject({ actor: { id: null, displayName: 'SYSTEM' }, actorRole: 'SYSTEM' });
      expect(decided.detail).toMatchObject({ requestedBy: officerId, trigger: 'RETRY' });
    });

    it('is a no-op after a decision (scenario "Retry after a decision is a no-op")', async () => {
      const created = await capture('Maria Santos');
      const first = await retry(created.body.id).expect(200);
      const second = await retry(created.body.id).expect(200);
      expect(first.body.id).toBe(created.body.decision.id);
      expect(second.body.id).toBe(first.body.id);
      const [{ n }] = await ds.query(
        `SELECT count(*)::int AS n FROM case_activity WHERE application_id = $1 AND action = 'DECISION_RECORDED'`, [created.body.id],
      );
      expect(n).toBe(1);
    });

    it('produces one record under concurrent retries', async () => {
      const id = await stuckApplication('Liza Navarro', 20_000_000, 24);
      const results = await Promise.all([retry(id), retry(id), retry(id)]);
      expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
      const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM decision_record WHERE application_id = $1', [id]);
      expect(n).toBe(1);
    });

    it('returns 404 for an unknown id and 400 for a malformed one (scenario "Retry with an unknown or malformed id")', async () => {
      expectProblem(await retry('00000000-0000-4000-8000-000000000000'), 404);
      expectProblem(await retry('not-a-uuid'), 400);
    });

    it('returns a readable 409 when the case cannot be decided automatically (scenario "Retry that cannot be decided automatically")', async () => {
      const oldVersion = await stuckApplication('Maria Santos', 15_000_000, 24, 'SUBMITTED', 'v5');
      const res = await retry(oldVersion);
      expectProblem(res, 409);
      expect(res.body.detail).toMatch(/pinned to product PL v5, which is no longer available/);

      const noRecord = await stuckApplication('Joel Reyes', 20_000_000, 36, 'REFERRED');
      const res2 = await retry(noRecord);
      expectProblem(res2, 409);
      expect(res2.body.detail).toMatch(/is REFERRED and has no automated decision/);
    });

    it('requires sign-in', async () => {
      const id = await stuckApplication('Maria Santos');
      expectProblem(await request(http).post(`/applications/${id}/decision`), 401);
    });

    it('denies every role but the loan officer (scenario "Role not allowed to trigger a decision")', async () => {
      const id = await stuckApplication('Maria Santos');
      for (const u of ['rina.aquino', 'marco.bautista', 'ella.reyes', 'diane.yu']) expectProblem(await retry(id, await tokenFor(app, u)), 403);
      const [{ status }] = await ds.query('SELECT status FROM loan_application WHERE id = $1', [id]);
      expect(status).toBe('SUBMITTED');
    });
  });
});
