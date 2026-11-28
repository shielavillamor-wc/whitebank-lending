import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SimulatorControl } from '../src/simulators/simulator-control.service';
import { createTestApp } from './app-factory';
import { applicantIds, applicationBody, auth, expectProblem, resetApplications, tokenFor } from './helpers';

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('application reads, decision records and replay (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;
  let officer: string;
  let compliance: string;
  let ids: Record<string, string>;
  let f1: request.Response;
  let f2: request.Response;
  let submittedId: string;

  const get = (path: string, token = officer) => request(http).get(path).set(auth(token));

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    ds = app.get(DataSource);
    await resetApplications(ds);
    officer = await tokenFor(app, 'paolo.tan');
    compliance = await tokenFor(app, 'diane.yu');
    ids = await applicantIds(ds);
    f1 = await request(http).post('/applications').set(auth(officer)).send(applicationBody(ids['Maria Santos'])).expect(201);
    f2 = await request(http).post('/applications').set(auth(officer)).send(applicationBody(ids['Joel Reyes'], '20000000', 36)).expect(201);
    const [{ id: staffId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'paolo.tan'`);
    [{ id: submittedId }] = await ds.query(
      `INSERT INTO loan_application (reference, applicant_id, product_code, product_config_version, amount_centavos, tenor_months,
         status, created_by, consent_credit_check, consent_data_processing, consent_terms, terms_version, consent_captured_at, channel)
       VALUES ('APP-' || nextval('application_reference_seq'), $1, 'PL', 'v6', 20000000, 24, 'SUBMITTED', $2, true, true, true, 'v3.2', now(), 'BACKOFFICE')
       RETURNING id`,
      [ids['Liza Navarro'], staffId],
    );
  });
  afterAll(async () => {
    app.get(SimulatorControl).reset();
    await resetApplications(ds);
    await ds.query(
      `UPDATE applicant SET obligations_centavos = 1200000, verified_income_centavos = 7800000 WHERE full_name = 'Maria Santos'`,
    );
    await app.close();
  });

  describe('applications (task 6.1)', () => {
    it('returns the same application on every read (scenario "Re-reading returns the same application")', async () => {
      const a = await get(`/applications/${f1.body.id}`).expect(200);
      const b = await get(`/applications/${f1.body.id}`).expect(200);
      expect(a.body).toEqual(b.body);
      expect(a.body).toEqual(f1.body);
    });

    it('has the documented fields and no government ID (scenario "Application view fields")', async () => {
      const res = await get(`/applications/${f2.body.id}`, await tokenFor(app, 'ella.reyes')).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(
        ['amountCentavos', 'applicant', 'consent', 'createdAt', 'createdBy', 'decision', 'id', 'productCode', 'productConfigVersion', 'reference', 'status', 'tenorMonths'].sort(),
      );
      expect(Object.keys(res.body.decision).sort()).toEqual(['decidedAt', 'grade', 'id', 'outcome', 'reasonCodes', 'score']);
      expect(res.body.decision.reasonCodes[0]).toEqual({ code: 'R01', staffText: 'Thin or no bureau file' });
      expect(res.body.applicant).toEqual({ id: ids['Joel Reyes'], fullName: 'Joel Reyes' });
      expect(res.text).not.toMatch(/government|PSN-/i);
    });

    it('filters by status (scenario "Filter by status")', async () => {
      const res = await get('/applications?status=REFERRED', await tokenFor(app, 'rina.aquino')).expect(200);
      expect(res.body.map((a: { id: string }) => a.id)).toEqual([f2.body.id]);
      const all = await get('/applications').expect(200);
      expect(all.body).toHaveLength(3);
    });

    it('rejects an invalid status filter (scenario "Invalid status filter")', async () => {
      const res = await get('/applications?status=BOGUS');
      expectProblem(res, 400);
      expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(['status']);
    });

    it('lets loan operations read an application (scenario "Loan operations can read applications")', async () => {
      const res = await get(`/applications/${f1.body.id}`, await tokenFor(app, 'marco.bautista')).expect(200);
      expect(Object.keys(res.body).filter((k) => /government/i.test(k))).toEqual([]);
    });

    it('returns 404 and 400 for unknown and malformed ids (scenario "Unknown or malformed application id")', async () => {
      expectProblem(await get(`/applications/${UNKNOWN}`), 404);
      expectProblem(await get('/applications/not-a-uuid'), 400);
      expectProblem(await get(`/applications/${UNKNOWN}/activity`), 404);
    });

    it('lists submission then the SYSTEM decision (scenario "Activity for an auto-decided application")', async () => {
      const res = await get(`/applications/${f1.body.id}/activity`, await tokenFor(app, 'ella.reyes')).expect(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0]).toMatchObject({
        action: 'APPLICATION_SUBMITTED', actor: { displayName: 'Paolo Tan' }, actorRole: 'LOAN_OFFICER', fromStatus: null, toStatus: 'SUBMITTED',
      });
      expect(res.body[1]).toMatchObject({
        action: 'DECISION_RECORDED', actor: { id: null, displayName: 'SYSTEM' }, actorRole: 'SYSTEM', fromStatus: 'SUBMITTED', toStatus: 'APPROVED',
        detail: { outcome: 'APPROVE', score: 746, grade: 'A', reasonCodes: [], ruleSetVersion: 'v4' },
      });
    });

    it('requires sign-in on every read', async () => {
      for (const path of [
        '/applications', `/applications/${f1.body.id}`, `/applications/${f1.body.id}/activity`, `/applications/${f1.body.id}/decision`,
        '/reason-codes', `/decision-records/${f1.body.decision.id}/replay`,
      ]) {
        expectProblem(await request(http).get(path), 401);
      }
    });
  });

  describe('decision records (task 6.2)', () => {
    it('holds inputs and versions (scenario "Decision record holds its inputs and versions")', async () => {
      const d = (await get(`/applications/${f1.body.id}/decision`, compliance).expect(200)).body;
      expect(d.ruleResults.map((r: { rule: string }) => r.rule).sort()).toEqual(
        ['age', 'auto-approval-limit', 'bureau-file', 'dti-after-loan', 'existing-default', 'income-mismatch', 'sanctions'],
      );
      expect(d.metrics).toEqual({ dtiExisting: '0.1538', dtiAfterLoan: '0.2571', incomeMismatch: '0.0000' });
      expect(d.terms).not.toBeNull();
      expect(d).toMatchObject({ ruleSetVersion: 'v4', scorecardVersion: 'PL-Score 3.2' });
      expect(d.inputs).toMatchObject({
        decisionDate: '2026-11-28', amountCentavos: '15000000', tenorMonths: 24,
        applicant: { fullName: 'Maria Santos', obligationsCentavos: '1200000' },
        product: { configVersion: 'v6' },
        bureau: { simulated: true, available: true }, aml: { simulated: true, available: true },
      });
      expect(JSON.stringify(d.inputs)).not.toMatch(/PSN-|governmentId/);
    });

    it('returns 404 for an undecided application (scenario "No decision yet")', async () => {
      const res = await get(`/applications/${submittedId}/decision`);
      expectProblem(res, 404);
      expect(res.body.detail).toBe('This application has not been decided yet.');
    });

    it('returns 404 for an unknown application (scenario "Decision for an unknown application")', async () => {
      expectProblem(await get(`/applications/${UNKNOWN}/decision`), 404);
    });

    it('denies the loan operations supervisor (scenario "Loan operations supervisor cannot read the decision record")', async () => {
      expectProblem(await get(`/applications/${f1.body.id}/decision`, await tokenFor(app, 'ella.reyes')), 403);
    });

    it('hides applicant financials from loan operations (scenario "Loan operations sees no applicant financial data")', async () => {
      const ops = (await get(`/applications/${f1.body.id}/decision`, await tokenFor(app, 'marco.bautista')).expect(200)).body;
      expect(ops.inputs.applicant).toEqual({ id: ids['Maria Santos'], fullName: 'Maria Santos' });
      expect(JSON.stringify(ops.inputs)).not.toMatch(/IncomeCentavos|obligationsCentavos|dateOfBirth|employer|customerSince/);
      expect(ops).toMatchObject({ outcome: 'APPROVE', terms: { totalRepayableCentavos: '19320000' } });
      for (const u of ['paolo.tan', 'rina.aquino', 'diane.yu']) {
        const full = (await get(`/applications/${f1.body.id}/decision`, await tokenFor(app, u)).expect(200)).body;
        expect(full.inputs.applicant).toMatchObject({ declaredIncomeCentavos: '7800000', obligationsCentavos: '1200000' });
      }
    });

    it('shows staff wording for reason codes (scenario "Readable reason codes on a referral")', async () => {
      const d = (await get(`/applications/${f2.body.id}/decision`).expect(200)).body;
      expect(d.reasonCodes).toEqual([
        { code: 'R01', staffText: 'Thin or no bureau file' },
        { code: 'R06', staffText: 'Score in referral band' },
      ]);
    });

    it('lists the catalogue to any role (scenario "Reason code catalogue")', async () => {
      const res = await get('/reason-codes', await tokenFor(app, 'ella.reyes')).expect(200);
      expect(res.body.map((r: { code: string }) => r.code)).toEqual(['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10']);
      for (const r of res.body) expect(Object.keys(r).sort()).toEqual(['borrowerText', 'code', 'staffText']);
      expect(res.body[9]).toMatchObject({ code: 'R10', staffText: 'Score below minimum' });
    });
  });

  describe('replay (task 6.2)', () => {
    const replay = (recordId: string, token = compliance) => get(`/decision-records/${recordId}/replay`, token);

    it('reproduces F1 and F2 (scenario "Replay reproduces the decision")', async () => {
      for (const created of [f1, f2]) {
        const res = await replay(created.body.decision.id).expect(200);
        expect(res.body.matches).toBe(true);
        expect(res.body.replayed).toEqual(res.body.stored);
        expect(res.body.stored).toMatchObject({ outcome: created.body.decision.outcome, score: created.body.decision.score });
      }
    });

    it('ignores later changes to applicant data and simulators (scenario "Replay is independent of today\'s data")', async () => {
      await ds.query(`UPDATE applicant SET obligations_centavos = 5000000, verified_income_centavos = 3000000 WHERE full_name = 'Maria Santos'`);
      app.get(SimulatorControl).set('credit-bureau', 'OUTAGE');
      const res = await replay(f1.body.decision.id).expect(200);
      expect(res.body.matches).toBe(true);
      expect(res.body.replayed).toMatchObject({ outcome: 'APPROVE', score: 746 });
    });

    it('denies loan operations and allows officers and approvers (scenario "Loan operations cannot replay")', async () => {
      for (const u of ['marco.bautista', 'ella.reyes']) expectProblem(await replay(f1.body.decision.id, await tokenFor(app, u)), 403);
      await replay(f1.body.decision.id, officer).expect(200);
      await replay(f1.body.decision.id, await tokenFor(app, 'rina.aquino')).expect(200);
    });

    it('returns 404 for an unknown record and 400 for a malformed id', async () => {
      expectProblem(await replay(UNKNOWN), 404);
      expectProblem(await replay('nope'), 400);
    });
  });
});
