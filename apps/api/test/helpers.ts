import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SEED_APPLICANTS } from '../src/database/seed-data';

/**
 * Clears applications, decisions and history between e2e files. TRUNCATE is not a row event,
 * so the append-only triggers allow it (design D7); the reference sequence restarts too.
 */
export async function resetApplications(ds: DataSource): Promise<void> {
  await ds.query(
    'TRUNCATE repayment_instalment, loan_account, booking, loan_offer, approval_decision, recommendation, info_request, ' +
      'decision_record, case_activity, loan_application, sim_core_account, sim_payout',
  );
  await ds.query('ALTER SEQUENCE sim_core_account_seq RESTART WITH 1201');
  await ds.query('ALTER SEQUENCE application_reference_seq RESTART WITH 1001');
  // Tests change applicant incomes and payout accounts; restore the seeded values.
  for (const a of SEED_APPLICANTS) {
    await ds.query(
      'UPDATE applicant SET verified_income_centavos = $1, obligations_centavos = $2, disbursement_account = $3 WHERE full_name = $4 AND date_of_birth = $5',
      [a.verifiedIncomeCentavos?.toString() ?? null, a.obligationsCentavos.toString(), a.disbursementAccount, a.fullName, a.dateOfBirth],
    );
  }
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
