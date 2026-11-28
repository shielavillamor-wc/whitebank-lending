import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './app-factory';
import { expectProblem, tokenFor } from './helpers';

describe('loan-products (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
  });
  afterAll(async () => app.close());

  it('returns PL limits exactly (scenario "Product limits returned exactly")', async () => {
    const res = await request(http).get('/products/PL').set('Authorization', `Bearer ${await tokenFor(app, 'paolo.tan')}`).expect(200);
    expect(res.body).toMatchObject({
      minAmountCentavos: '2000000', maxAmountCentavos: '50000000', minTenorMonths: 6, maxTenorMonths: 36,
      autoApprovalLimitCentavos: '30000000', configVersion: 'v6',
    });
  });

  it('returns rates exactly as configured (scenario "Pricing by grade returned exactly as configured")', async () => {
    const res = await request(http).get('/products/PL').set('Authorization', `Bearer ${await tokenFor(app, 'ella.reyes')}`).expect(200);
    expect(res.body.monthlyRatePctByGrade).toEqual({ A: '1.2', B: '1.4', C: '1.6', D: '1.8', E: '2.0' });
  });

  it('encodes money as integer strings and rates as decimal strings (scenario "Money fields are integer strings")', async () => {
    const res = await request(http).get('/products/PL').set('Authorization', `Bearer ${await tokenFor(app, 'paolo.tan')}`).expect(200);
    const moneyKeys = Object.keys(res.body).filter((k) => k.endsWith('Centavos'));
    expect(moneyKeys.length).toBe(3);
    for (const k of moneyKeys) expect(res.body[k]).toMatch(/^-?\d+$/);
    for (const r of Object.values(res.body.monthlyRatePctByGrade)) expect(r).toMatch(/^\d+(\.\d+)?$/);
  });

  it('lists products for an approver (scenario "List products")', async () => {
    const res = await request(http).get('/products').set('Authorization', `Bearer ${await tokenFor(app, 'rina.aquino')}`).expect(200);
    expect(res.body.map((p: { code: string }) => p.code)).toContain('PL');
  });

  it('returns 404 for an unknown code (scenario "Unknown product code")', async () => {
    const res = await request(http).get('/products/XX').set('Authorization', `Bearer ${await tokenFor(app, 'paolo.tan')}`);
    expectProblem(res, 404);
    expect(res.body.detail).toBe('Loan product XX not found');
  });

  it('requires a token (scenario "Unauthenticated product request")', async () => {
    expectProblem(await request(http).get('/products'), 401);
  });
});
