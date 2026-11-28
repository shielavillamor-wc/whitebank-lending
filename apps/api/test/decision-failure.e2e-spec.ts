import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DECISION_ENGINE } from '../src/applications/decision.service';
import { createTestApp } from './app-factory';
import { applicantIds, applicationBody, auth, resetApplications, tokenFor } from './helpers';

describe('decision failure after capture (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;

  beforeAll(async () => {
    const failingEngine = () => {
      throw new Error('simulated engine crash');
    };
    app = await createTestApp([], [{ token: DECISION_ENGINE, value: failingEngine }]);
    ds = app.get(DataSource);
    await resetApplications(ds);
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  it('keeps the application SUBMITTED and returns 201 (scenario "Decision failure after capture keeps the application")', async () => {
    const ids = await applicantIds(ds);
    const token = await tokenFor(app, 'paolo.tan');
    const res = await request(app.getHttpServer()).post('/applications').set(auth(token)).send(applicationBody(ids['Maria Santos'])).expect(201);
    expect(res.body).toMatchObject({ status: 'SUBMITTED', decision: null });

    const activity = await request(app.getHttpServer()).get(`/applications/${res.body.id}/activity`).set(auth(token)).expect(200);
    expect(activity.body.map((e: { action: string }) => e.action)).toEqual(['APPLICATION_SUBMITTED']);
    const [{ n }] = await ds.query('SELECT count(*)::int AS n FROM decision_record');
    expect(n).toBe(0);
  });
});
