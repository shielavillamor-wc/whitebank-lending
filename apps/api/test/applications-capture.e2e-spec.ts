import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './app-factory';
import { applicantIds, applicationBody, auth, expectProblem, resetApplications, tokenFor } from './helpers';

describe('application capture (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;
  let officer: string;
  let ids: Record<string, string>;

  const post = (body: unknown, token = officer) => request(http).post('/applications').set(auth(token)).send(body as object);
  const count = async () => Number((await ds.query('SELECT count(*)::int AS n FROM loan_application'))[0].n);
  const fields = (res: request.Response) => (res.body.errors as Array<{ field: string }>).map((e) => e.field).sort();

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    ds = app.get(DataSource);
    officer = await tokenFor(app, 'paolo.tan');
    ids = await applicantIds(ds);
  });
  beforeEach(() => resetApplications(ds));
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  describe('capture', () => {
    it('captures the F1 application (scenario "Officer captures the F1 application")', async () => {
      const res = await post(applicationBody(ids['Maria Santos'])).expect(201);
      expect(res.body).toMatchObject({
        productConfigVersion: 'v6', amountCentavos: '15000000', tenorMonths: 24, status: 'APPROVED', productCode: 'PL',
        applicant: { id: ids['Maria Santos'], fullName: 'Maria Santos' }, createdBy: { displayName: 'Paolo Tan' },
      });
      expect(res.body.reference).toMatch(/^APP-\d{4}$/);
      expect(res.body.decision).not.toBeNull();
    });

    it('records consent with terms version, channel and time (scenario "Consent is recorded")', async () => {
      const created = await post(applicationBody(ids['Joel Reyes'], '20000000', 36)).expect(201);
      const res = await request(http).get(`/applications/${created.body.id}`).set(auth(officer)).expect(200);
      expect(res.body.consent).toMatchObject({ creditCheck: true, dataProcessing: true, termsAccepted: true, termsVersion: 'v3.2', channel: 'BACKOFFICE' });
      expect(Number.isNaN(Date.parse(res.body.consent.capturedAt))).toBe(false);
    });

    it('denies every other role (scenario "Role not allowed to capture")', async () => {
      for (const u of ['rina.aquino', 'marco.bautista', 'ella.reyes', 'diane.yu']) {
        const res = await post(applicationBody(ids['Maria Santos']), await tokenFor(app, u));
        expectProblem(res, 403);
      }
      expect(await count()).toBe(0);
    });

    it('requires a token (scenario "Unauthenticated capture")', async () => {
      expectProblem(await request(http).post('/applications').send(applicationBody(ids['Maria Santos'])), 401);
    });
  });

  describe('validation', () => {
    it('rejects an amount below the minimum with a peso message (scenario "Amount below the product minimum")', async () => {
      const res = await post(applicationBody(ids['Maria Santos'], '1999999'));
      expectProblem(res, 400);
      expect(res.body.errors).toEqual([{ field: 'amountCentavos', message: 'Amount must be between ₱20,000.00 and ₱500,000.00.' }]);
      expect(await count()).toBe(0);
    });

    it('rejects an amount above the maximum (scenario "Amount above the product maximum")', async () => {
      const res = await post(applicationBody(ids['Maria Santos'], '50000001'));
      expectProblem(res, 400);
      expect(fields(res)).toEqual(['amountCentavos']);
    });

    it('rejects a tenor outside 6–36 (scenario "Tenor outside the product range")', async () => {
      for (const tenor of [5, 37]) {
        const res = await post(applicationBody(ids['Maria Santos'], '15000000', tenor));
        expectProblem(res, 400);
        expect(res.body.errors).toEqual([{ field: 'tenorMonths', message: 'Tenor must be 6 to 36 months.' }]);
      }
    });

    it('reports every missing field (scenario "Incomplete application")', async () => {
      const { applicantId: _a, tenorMonths: _t, ...body } = applicationBody(ids['Maria Santos']);
      const res = await post(body);
      expectProblem(res, 400);
      expect(fields(res)).toEqual(expect.arrayContaining(['applicantId', 'tenorMonths']));
      expect(new Set(fields(res))).toEqual(new Set(['applicantId', 'tenorMonths']));
    });

    it('rejects malformed amounts (scenario "Malformed amount")', async () => {
      for (const amount of ['150000.50', 15000000, 'abc']) {
        const res = await post({ ...applicationBody(ids['Maria Santos']), amountCentavos: amount });
        expectProblem(res, 400);
        expect(new Set(fields(res))).toEqual(new Set(['amountCentavos']));
      }
    });

    it('requires every consent (scenario "Consent missing")', async () => {
      const body = applicationBody(ids['Maria Santos']);
      const res = await post({ ...body, consent: { ...body.consent, creditCheck: false } });
      expectProblem(res, 400);
      expect(res.body.errors).toEqual([{ field: 'consent.creditCheck', message: 'Consent to the credit bureau check is required.' }]);
      const noConsent = await post({ ...body, consent: undefined });
      expect(fields(noConsent)).toContain('consent');
      expect(await count()).toBe(0);
    });

    it('rejects an unknown applicant or product (scenario "Unknown applicant or product")', async () => {
      const unknownApplicant = await post(applicationBody('00000000-0000-4000-8000-000000000000'));
      expectProblem(unknownApplicant, 400);
      expect(fields(unknownApplicant)).toEqual(['applicantId']);
      const unknownProduct = await post({ ...applicationBody(ids['Maria Santos']), productCode: 'XX' });
      expectProblem(unknownProduct, 400);
      expect(fields(unknownProduct)).toEqual(['productCode']);
    });
  });

  describe('duplicate protection', () => {
    it('rejects a second open application (scenario "Second open application rejected")', async () => {
      const first = await post(applicationBody(ids['Maria Santos'])).expect(201);
      const res = await post(applicationBody(ids['Maria Santos'], '10000000', 12));
      expectProblem(res, 409);
      expect(res.body.detail).toBe(`Maria Santos already has an open Personal Loan application (${first.body.reference}).`);
      expect(await count()).toBe(1);
    });

    it('creates exactly one of two concurrent duplicates (scenario "Concurrent duplicates")', async () => {
      const results = await Promise.all([post(applicationBody(ids['Joel Reyes'])), post(applicationBody(ids['Joel Reyes']))]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await count()).toBe(1);
    });

    it('lets a declined applicant apply again (scenario "Declined application does not block")', async () => {
      const first = await post(applicationBody(ids['Ramon Cruz'], '5000000', 12)).expect(201);
      expect(first.body.status).toBe('DECLINED');
      const second = await post(applicationBody(ids['Ramon Cruz'], '5000000', 12)).expect(201);
      expect(second.body.reference).not.toBe(first.body.reference);
    });
  });
});
