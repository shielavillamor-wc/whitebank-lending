import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SimulatorControl } from '../src/simulators/simulator-control.service';
import { createTestApp } from './app-factory';
import { applicantIds, applicationBody, auth, expectProblem, resetApplications, tokenFor } from './helpers';

describe('simulator controls (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;
  let officer: string;
  let ids: Record<string, string>;

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    ds = app.get(DataSource);
    await resetApplications(ds);
    officer = await tokenFor(app, 'paolo.tan');
    ids = await applicantIds(ds);
  });
  afterEach(() => app.get(SimulatorControl).reset());
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  it('lists both simulators in NORMAL mode (scenario "List simulators")', async () => {
    const res = await request(http).get('/simulators').set(auth(await tokenFor(app, 'diane.yu'))).expect(200);
    expect(res.body).toEqual([
      { service: 'credit-bureau', provider: 'SimBureau', mode: 'NORMAL', simulated: true },
      { service: 'aml-screening', provider: 'SimAML', mode: 'NORMAL', simulated: true },
      { service: 'statement-analysis', provider: 'SimStatements', mode: 'NORMAL', simulated: true },
      { service: 'e-signature', provider: 'SimESign', mode: 'NORMAL', simulated: true },
      { service: 'core-banking', provider: 'SimCore', mode: 'NORMAL', simulated: true },
      { service: 'disbursement', provider: 'SimPayouts', mode: 'NORMAL', simulated: true },
    ]);
  });

  it('switches the bureau to OUTAGE and back; decisions in between refer with R07 (scenario "Switch the bureau to outage and back")', async () => {
    const ops = await tokenFor(app, 'marco.bautista');
    const down = await request(http).put('/simulators/credit-bureau').set(auth(ops)).send({ mode: 'OUTAGE' }).expect(200);
    expect(down.body).toMatchObject({ service: 'credit-bureau', mode: 'OUTAGE', simulated: true });

    const captured = await request(http).post('/applications').set(auth(officer)).send(applicationBody(ids['Maria Santos'])).expect(201);
    expect(captured.body.status).toBe('REFERRED');
    expect(captured.body.decision.reasonCodes.map((r: { code: string }) => r.code)).toEqual(['R07']);

    const up = await request(http).put('/simulators/credit-bureau').set(auth(ops)).send({ mode: 'NORMAL' }).expect(200);
    expect(up.body.mode).toBe('NORMAL');
    const list = await request(http).get('/simulators').set(auth(ops)).expect(200);
    expect(list.body[0].mode).toBe('NORMAL');
  });

  it('rejects an invalid mode (scenario "Invalid mode")', async () => {
    const res = await request(http).put('/simulators/credit-bureau').set(auth(officer)).send({ mode: 'BROKEN' });
    expectProblem(res, 400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(['mode']);
  });

  it('returns 404 for an unknown service (scenario "Unknown service")', async () => {
    expectProblem(await request(http).put('/simulators/fraud-screening').set(auth(officer)).send({ mode: 'OUTAGE' }), 404);
  });

  it('rejects a mode the service does not support (scenario "Mode not supported by the service")', async () => {
    const res = await request(http).put('/simulators/credit-bureau').set(auth(officer)).send({ mode: 'TIMEOUT_AFTER_CREATE' });
    expectProblem(res, 400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(['mode']);
    await request(http).put('/simulators/core-banking').set(auth(officer)).send({ mode: 'TIMEOUT_AFTER_CREATE' }).expect(200);
  });

  it('lets compliance list but not change modes (scenario "Compliance cannot change a simulator")', async () => {
    const diane = await tokenFor(app, 'diane.yu');
    const res = await request(http).put('/simulators/credit-bureau').set(auth(diane)).send({ mode: 'OUTAGE' });
    expectProblem(res, 403);
    expect(res.body.detail).toBe('Your role (COMPLIANCE) is not permitted to perform this action.');
    const list = await request(http).get('/simulators').set(auth(diane)).expect(200);
    expect(list.body[0]).toMatchObject({ service: 'credit-bureau', mode: 'NORMAL' });
  });

  it('requires sign-in (scenario "Controls require sign-in")', async () => {
    expectProblem(await request(http).get('/simulators'), 401);
    expectProblem(await request(http).put('/simulators/credit-bureau').send({ mode: 'OUTAGE' }), 401);
  });
});
