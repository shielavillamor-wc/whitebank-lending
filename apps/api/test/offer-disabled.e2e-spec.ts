import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { expectProblem, resetApplications } from './helpers';
import { Flow } from './booking-helpers';
import { setup } from './review-helpers';

// Simulator controls off for this file only; jest gives each file its own module registry.
process.env.SIMULATOR_CONTROLS_ENABLED = 'false';

describe('simulated acceptance disabled (e2e)', () => {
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

  it('returns 404 when SIMULATOR_CONTROLS_ENABLED is false (scenario "Simulated acceptance disabled")', async () => {
    const flow = await Flow.create(app);
    const id = await flow.f1Approved(await setup(ds));
    expectProblem(await flow.accept(id, flow.tokens.officer), 404);
    const [{ status }] = await ds.query('SELECT status FROM loan_application WHERE id = $1', [id]);
    expect(status).toBe('APPROVED');
  });
});
