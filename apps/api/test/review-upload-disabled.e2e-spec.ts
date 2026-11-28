import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { expectProblem, resetApplications, tokenFor } from './helpers';
import { F2, setup } from './review-helpers';

// Simulator controls off for this file only; jest gives each file its own module registry.
process.env.SIMULATOR_CONTROLS_ENABLED = 'false';

describe('simulated upload disabled (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;

  beforeAll(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createTestApp } = require('./app-factory') as typeof import('./app-factory');
    app = await createTestApp();
    ds = app.get(DataSource);
    await resetApplications(ds);
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  it('returns 404 when SIMULATOR_CONTROLS_ENABLED is false (scenario "Simulated upload disabled")', async () => {
    const ids = await setup(ds);
    const f2 = new F2(app.getHttpServer(), await tokenFor(app, 'paolo.tan'));
    const id = await f2.capture(ids['Joel Reyes']);
    const req = await f2.requestInfo(id).expect(201);
    expectProblem(await f2.upload(id, req.body.id), 404);
    const [{ status }] = await ds.query('SELECT status FROM info_request WHERE id = $1', [req.body.id]);
    expect(status).toBe('OPEN');
  });
});
