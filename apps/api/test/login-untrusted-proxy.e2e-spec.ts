import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { expectProblem } from './helpers';

// No trusted proxy and a low limit for this file only.
process.env.LOGIN_RATE_LIMIT = '3';
delete process.env.TRUST_PROXY;

describe('sign-in rate limit without a trusted proxy (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createTestApp } = require('./app-factory') as typeof import('./app-factory');
    app = await createTestApp();
  });
  afterAll(async () => app.close());

  it('ignores X-Forwarded-For (scenario "Forwarded address ignored without trust")', async () => {
    const attempt = (ip: string) =>
      request(app.getHttpServer()).post('/auth/login').set('X-Forwarded-For', ip).send({ username: 'paolo.tan', password: 'wrong' });
    for (const ip of ['198.51.100.1', '198.51.100.2', '198.51.100.3']) expect((await attempt(ip)).status).toBe(401);
    expectProblem(await attempt('198.51.100.4'), 429);
  });
});
