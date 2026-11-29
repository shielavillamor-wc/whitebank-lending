import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SimulatorControl } from '../src/simulators/simulator-control.service';
import { createTestApp } from './app-factory';
import { auth, expectProblem, resetApplications, tokenFor } from './helpers';
import { Flow } from './booking-helpers';
import { setup } from './review-helpers';

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('loan offer (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let ids: Record<string, string>;
  let flow: Flow;

  const status = async (id: string) => (await ds.query('SELECT status FROM loan_application WHERE id = $1', [id]))[0].status;
  const offers = async (id: string) => Number((await ds.query('SELECT count(*)::int AS n FROM loan_offer WHERE application_id = $1', [id]))[0].n);

  beforeAll(async () => {
    app = await createTestApp();
    ds = app.get(DataSource);
    ids = await setup(ds);
    flow = await Flow.create(app);
  });
  beforeEach(async () => {
    app.get(SimulatorControl).reset();
    await resetApplications(ds);
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  it('accepts and signs the F1 offer (scenarios "F1 offer accepted and signed", "Terms of an auto-approved application", "F1 disclosure")', async () => {
    const id = await flow.f1Approved(ids);
    const res = await flow.accept(id).expect(201);
    expect(res.body).toMatchObject({
      amountCentavos: '15000000', tenorMonths: 24, monthlyRatePct: '1.2', interestCentavos: '4320000', totalRepayableCentavos: '19320000',
      termsSource: 'AUTOMATED_DECISION',
      processingFeeCentavos: '300000', netProceedsCentavos: '14700000', instalmentCentavos: '805000', lastInstalmentCentavos: '805000',
      effectiveAnnualRatePct: '31.57', latePaymentPenalty: '3% of amount due per month',
      documents: ['LOAN_AGREEMENT', 'DISCLOSURE_STATEMENT', 'PROMISSORY_NOTE'],
      signature: { provider: 'SimESign', simulated: true },
      applicationStatus: 'DOCUMENTS_SIGNED',
    });
    expect(res.body.signature.envelopeReference).toMatch(/^ENV-/);
    expect(await status(id)).toBe('DOCUMENTS_SIGNED');
  });

  it('uses the approver terms for F2 (scenarios "Terms of an approver-approved application", "F2 disclosure", "Offer read")', async () => {
    const id = await flow.f2Approved(ids);
    await flow.accept(id, flow.tokens.officer).expect(201);
    const res = await flow.get(`/applications/${id}/offer`, flow.tokens.ella).expect(200);
    expect(res.body).toMatchObject({
      amountCentavos: '12000000', tenorMonths: 36, monthlyRatePct: '1.6', interestCentavos: '6912000', totalRepayableCentavos: '18912000',
      termsSource: 'APPROVER_DECISION',
      processingFeeCentavos: '240000', netProceedsCentavos: '11760000', instalmentCentavos: '525333', lastInstalmentCentavos: '525345',
      effectiveAnnualRatePct: '39.83', signature: { provider: 'SimESign', simulated: true },
    });
  });

  it('refuses outside APPROVED and never stores a second offer (scenario "Acceptance outside approval")', async () => {
    const referred = await request(app.getHttpServer()).post('/applications').set(auth(flow.tokens.officer))
      .send({ applicantId: ids['Joel Reyes'], productCode: 'PL', amountCentavos: '20000000', tenorMonths: 36, consent: { creditCheck: true, dataProcessing: true, termsAccepted: true } })
      .expect(201);
    const r1 = await flow.accept(referred.body.id);
    expectProblem(r1, 409);
    expect(r1.body.detail).toMatch(/is REFERRED; accepting the offer is only possible when it is APPROVED/);
    const id = await flow.signed(await flow.f1Approved(ids));
    expectProblem(await flow.accept(id), 409);
    expect(await offers(id)).toBe(1);
  });

  it('stores exactly one offer for concurrent acceptances (scenario "Concurrent acceptances")', async () => {
    const id = await flow.f1Approved(ids);
    const results = await Promise.all([flow.accept(id), flow.accept(id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await offers(id)).toBe(1);
  });

  it('returns 503 and keeps APPROVED when e-signature is down (scenario "E-signature unavailable")', async () => {
    const id = await flow.f1Approved(ids);
    for (const mode of ['OUTAGE', 'TIMEOUT'] as const) {
      app.get(SimulatorControl).set('e-signature', mode);
      const res = await flow.accept(id);
      expectProblem(res, 503);
      expect(res.body.detail).toBe('The e-signature service is unavailable; nothing was signed. Try again.');
    }
    expect(await status(id)).toBe('APPROVED');
    expect(await offers(id)).toBe(0);
  });

  it('denies approver, supervisor and compliance (scenario "Role not allowed to simulate acceptance")', async () => {
    const id = await flow.f1Approved(ids);
    for (const u of ['rina.aquino', 'ella.reyes', 'diane.yu']) expectProblem(await flow.accept(id, await tokenFor(app, u)), 403);
  });

  it('returns 404 and 400 for unknown and malformed ids (scenario "Unknown or malformed application id")', async () => {
    expectProblem(await flow.accept(UNKNOWN), 404);
    expectProblem(await flow.accept('nope'), 400);
    expectProblem(await flow.get(`/applications/${UNKNOWN}/offer`, flow.tokens.marco), 404);
    expectProblem(await flow.get('/applications/nope/offer', flow.tokens.marco), 400);
  });

  it('requires sign-in (scenario "Acceptance requires sign-in")', async () => {
    const id = await flow.f1Approved(ids);
    expectProblem(await request(app.getHttpServer()).post(`/applications/${id}/simulated-acceptance`), 401);
    expectProblem(await request(app.getHttpServer()).get(`/applications/${id}/offer`), 401);
  });

  it('returns 404 before acceptance (scenario "No offer yet")', async () => {
    const id = await flow.f1Approved(ids);
    const res = await flow.get(`/applications/${id}/offer`, flow.tokens.marco);
    expectProblem(res, 404);
    expect(res.body.detail).toBe('This application has no signed offer yet.');
  });

  it('records the simulated borrower acceptance (scenario "Acceptance activity")', async () => {
    const id = await flow.signed(await flow.f1Approved(ids));
    const [{ id: marcoId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'marco.bautista'`);
    const activity = (await flow.get(`/applications/${id}/activity`, flow.tokens.officer).expect(200)).body;
    expect(activity.at(-1)).toMatchObject({
      action: 'OFFER_ACCEPTED_AND_SIGNED', actor: { id: null, displayName: 'Borrower (SIMULATED)' }, actorRole: 'BORROWER',
      fromStatus: 'APPROVED', toStatus: 'DOCUMENTS_SIGNED',
      detail: { simulated: true, simulatedBy: marcoId, documents: ['LOAN_AGREEMENT', 'DISCLOSURE_STATEMENT', 'PROMISSORY_NOTE'] },
    });
    expect(activity.at(-1).detail.envelopeReference).toMatch(/^ENV-/);
  });
});
