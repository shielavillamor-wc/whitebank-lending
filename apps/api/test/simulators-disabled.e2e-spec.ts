import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { auth, expectProblem, tokenFor } from './helpers';

// Controls off for this file only; jest gives each test file its own module registry, so AppModule reads it fresh.
process.env.SIMULATOR_CONTROLS_ENABLED = 'false';

describe('simulator controls disabled (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createTestApp } = require('./app-factory') as typeof import('./app-factory');
    app = await createTestApp();
  });
  afterAll(async () => app.close());

  it('returns 404 on both endpoints when SIMULATOR_CONTROLS_ENABLED is false (scenario "Controls disabled")', async () => {
    const token = await tokenFor(app, 'paolo.tan');
    expectProblem(await request(app.getHttpServer()).put('/simulators/credit-bureau').set(auth(token)).send({ mode: 'OUTAGE' }), 404);
    expectProblem(await request(app.getHttpServer()).get('/simulators').set(auth(token)), 404);
  });
});
