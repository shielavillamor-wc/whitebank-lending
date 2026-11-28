import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './app-factory';
import { expectProblem, tokenFor } from './helpers';

type ApplicantView = Record<string, unknown> & { id: string; fullName: string };

describe('applicant-records (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let officer: string;
  let byName: Record<string, ApplicantView>;

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    officer = await tokenFor(app, 'paolo.tan');
    const res = await request(http).get('/applicants').set('Authorization', `Bearer ${officer}`).expect(200);
    byName = Object.fromEntries((res.body as ApplicantView[]).map((a) => [a.fullName, a]));
  });
  afterAll(async () => app.close());

  const get = (id: string, token = officer) => request(http).get(`/applicants/${id}`).set('Authorization', `Bearer ${token}`);

  it('lists the demo applicants (scenario "Demo applicants present")', () => {
    expect(Object.keys(byName)).toEqual(
      expect.arrayContaining(['Maria Santos', 'Joel Reyes', 'Ramon Cruz', 'Nico Villareal', 'Liza Navarro']),
    );
  });

  it('returns F1 attributes (scenario "F1 applicant attributes")', async () => {
    const res = await get(byName['Maria Santos'].id).expect(200);
    expect(res.body).toMatchObject({
      age: 31, employer: 'Lumen Health Systems', declaredIncomeCentavos: '7800000', verifiedIncomeCentavos: '7800000',
      obligationsCentavos: '1200000', bureauFile: 'FULL', sanctionsFlag: false,
    });
    expect(res.body.customerSince).not.toBeNull();
  });

  it('returns F2 attributes (scenario "F2 applicant attributes")', async () => {
    const res = await get(byName['Joel Reyes'].id).expect(200);
    expect(res.body).toMatchObject({
      age: 27, employer: 'Brightline BPO Services', declaredIncomeCentavos: '5600000', verifiedIncomeCentavos: null,
      obligationsCentavos: '600000', bureauFile: 'THIN', customerSince: null,
    });
  });

  it('returns knockout and referral attributes (scenario "Knockout and referral applicants")', () => {
    expect(byName['Ramon Cruz'].sanctionsFlag).toBe(true);
    expect(byName['Nico Villareal']).toMatchObject({ obligationsCentavos: '1850000', verifiedIncomeCentavos: '7000000' });
    expect(byName['Liza Navarro']).toMatchObject({ declaredIncomeCentavos: '8500000', verifiedIncomeCentavos: '6400000' });
  });

  it('lets an officer read one applicant (scenario "Officer reads an applicant")', async () => {
    const res = await get(byName['Joel Reyes'].id).expect(200);
    expect(res.body.fullName).toBe('Joel Reyes');
  });

  it('lets approver and compliance read applicants', async () => {
    for (const u of ['rina.aquino', 'diane.yu']) await get(byName['Joel Reyes'].id, await tokenFor(app, u)).expect(200);
  });

  it('denies loan operations on list and by id (scenarios "Loan operations denied", "Role not allowed")', async () => {
    const ops = await tokenFor(app, 'marco.bautista');
    const list = await request(http).get('/applicants').set('Authorization', `Bearer ${ops}`);
    expectProblem(list, 403);
    expect(list.body.detail).toBe('Your role (LOAN_OPERATIONS) is not permitted to perform this action.');
    expectProblem(await get(byName['Joel Reyes'].id, ops), 403);
  });

  it('denies the loan operations supervisor (scenario "Loan operations supervisor denied")', async () => {
    const res = await request(http).get('/applicants').set('Authorization', `Bearer ${await tokenFor(app, 'ella.reyes')}`);
    expectProblem(res, 403);
  });

  it('requires a token on list and by id', async () => {
    expectProblem(await request(http).get('/applicants'), 401);
    expectProblem(await request(http).get(`/applicants/${byName['Maria Santos'].id}`), 401);
  });

  it('returns 404 for an unknown id (scenario "Unknown applicant id")', async () => {
    expectProblem(await get('00000000-0000-4000-8000-000000000000'), 404);
  });

  it('returns 400 for a malformed id (scenario "Malformed applicant id")', async () => {
    expectProblem(await get('not-a-uuid'), 400);
  });

  it('only exposes a masked government ID (scenario "Masked ID in responses")', async () => {
    const res = await get(byName['Maria Santos'].id).expect(200);
    expect(res.body.governmentIdMasked).toMatch(/^PSN-••••-••••-\d{4}$/);
    expect(res.body.governmentIdMasked.endsWith('1552')).toBe(true);
    expect(res.text).not.toContain('4821-7730');
    expect(Object.keys(res.body).filter((k) => /government/i.test(k))).toEqual(['governmentIdMasked']);
  });
});
