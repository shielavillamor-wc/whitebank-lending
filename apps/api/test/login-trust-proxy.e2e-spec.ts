import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { expectProblem } from './helpers';

// Trusted backoffice hop and a low limit for this file only (own module registry per file).
process.env.LOGIN_RATE_LIMIT = '3';
process.env.TRUST_PROXY = 'loopback';

describe('sign-in rate limit per client behind a trusted proxy (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createTestApp } = require('./app-factory') as typeof import('./app-factory');
    app = await createTestApp();
  });
  afterAll(async () => app.close());

  it('keeps a separate limit per forwarded client (scenario "Separate limits behind the backoffice")', async () => {
    const attempt = (ip: string, password: string) =>
      request(app.getHttpServer()).post('/auth/login').set('X-Forwarded-For', ip).send({ username: 'paolo.tan', password });
    for (let i = 0; i < 3; i++) expect((await attempt('203.0.113.10', 'wrong')).status).toBe(401);
    const blocked = await attempt('203.0.113.10', 'wrong');
    expectProblem(blocked, 429);
    expect(blocked.body.detail).toBe('Too many sign-in attempts. Wait a minute and try again.');
    expect((await attempt('203.0.113.20', 'whitebank-demo')).status).toBe(200);
  });
});
