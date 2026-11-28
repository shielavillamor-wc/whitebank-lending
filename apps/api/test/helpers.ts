import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';

/**
 * Clears applications, decisions and history between e2e files. TRUNCATE is not a row event,
 * so the append-only triggers allow it (design D7); the reference sequence restarts too.
 */
export async function resetApplications(ds: DataSource): Promise<void> {
  await ds.query('TRUNCATE decision_record, case_activity, loan_application');
  await ds.query('ALTER SEQUENCE application_reference_seq RESTART WITH 1001');
}

export const DEMO_PASSWORD = 'whitebank-demo';

export async function tokenFor(app: INestApplication, username: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ username, password: DEMO_PASSWORD }).expect(200);
  return res.body.accessToken as string;
}

export function expectProblem(res: request.Response, status: number) {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.body.status).toBe(status);
}

/** Seeded applicant ids by full name. */
export async function applicantIds(ds: DataSource): Promise<Record<string, string>> {
  const rows: Array<{ id: string; full_name: string }> = await ds.query('SELECT id, full_name FROM applicant');
  return Object.fromEntries(rows.map((r) => [r.full_name, r.id]));
}

export const ALL_CONSENTS = { creditCheck: true, dataProcessing: true, termsAccepted: true };

export function applicationBody(applicantId: string, amountCentavos = '15000000', tenorMonths = 24) {
  return { applicantId, productCode: 'PL', amountCentavos, tenorMonths, consent: { ...ALL_CONSENTS } };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
