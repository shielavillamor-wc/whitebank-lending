import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { expectProblem } from './helpers';

// A low limit for this file only; jest gives each test file its own module registry, so AppModule reads it fresh.
process.env.LOGIN_RATE_LIMIT = '3';

describe('POST /auth/login rate limit (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createTestApp } = require('./app-factory') as typeof import('./app-factory');
    app = await createTestApp();
  });
  afterAll(async () => app.close());

  it('returns 429 problem+json after LOGIN_RATE_LIMIT attempts per minute', async () => {
    const attempt = () => request(app.getHttpServer()).post('/auth/login').send({ username: 'paolo.tan', password: 'wrong' });
    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
    const res = await attempt();
    expectProblem(res, 429);
    expect(res.body.detail).toBe('Too many sign-in attempts. Wait a minute and try again.');
  });
});
