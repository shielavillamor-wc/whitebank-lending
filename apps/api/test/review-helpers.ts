import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { applicantIds, applicationBody, auth } from './helpers';

type Http = ReturnType<INestApplication['getHttpServer']>;

/** Steps of the F2 referral flow, each asserting success. */
export class F2 {
  constructor(
    private readonly http: Http,
    private readonly officer: string,
  ) {}

  async capture(applicantId: string, amount = '20000000', tenor = 36): Promise<string> {
    const res = await request(this.http).post('/applications').set(auth(this.officer)).send(applicationBody(applicantId, amount, tenor)).expect(201);
    return res.body.id as string;
  }

  requestInfo(id: string, body: object = { items: ['BANK_STATEMENTS_3M'], dueInDays: 3 }, token = this.officer) {
    return request(this.http).post(`/applications/${id}/info-requests`).set(auth(token)).send(body);
  }

  upload(id: string, requestId: string, token = this.officer) {
    return request(this.http).post(`/applications/${id}/info-requests/${requestId}/simulated-upload`).set(auth(token)).send();
  }

  recommend(id: string, body: object, token = this.officer) {
    return request(this.http).post(`/applications/${id}/recommendation`).set(auth(token)).send(body);
  }

  decide(id: string, body: object, token: string) {
    return request(this.http).post(`/applications/${id}/approval-decision`).set(auth(token)).send(body);
  }

  /** Captured, info requested, uploaded: REFERRED with verified income ₱54,800. */
  async reviewed(applicantId: string): Promise<string> {
    const id = await this.capture(applicantId);
    const req = await this.requestInfo(id).expect(201);
    await this.upload(id, req.body.id).expect(200);
    return id;
  }

  /** The F2 counter-offer: ₱120,000 / 36, override O06. */
  /** Pass overrideReason null to leave it out. */
  counterOffer(amount = '12000000', tenor = 36, overrideReason: string | null = 'O06') {
    return {
      action: 'COUNTER_OFFER', amountCentavos: amount, tenorMonths: tenor, rationale: 'Thin file; lower amount keeps repayments affordable.',
      ...(overrideReason === null ? {} : { overrideReason }),
    };
  }

  async pending(applicantId: string, body = this.counterOffer(), token = this.officer): Promise<string> {
    const id = await this.reviewed(applicantId);
    await this.recommend(id, body, token).expect(201);
    return id;
  }
}

export async function setup(ds: DataSource) {
  return applicantIds(ds);
}

/** Creates (or refreshes) a test staff user sharing the demo password hash. */
export async function testUser(
  ds: DataSource, username: string, role: string, limit: string | null = null, grades: string[] | null = null,
): Promise<string> {
  const [{ password_hash }] = await ds.query(`SELECT password_hash FROM staff_user WHERE username = 'paolo.tan'`);
  const [{ id }] = await ds.query(
    `INSERT INTO staff_user (username, display_name, role, password_hash, authority_limit_centavos, approvable_grades)
     VALUES ($1, $1, $2, $3, $4, $5)
     ON CONFLICT (username) DO UPDATE SET role = EXCLUDED.role, authority_limit_centavos = EXCLUDED.authority_limit_centavos,
       approvable_grades = EXCLUDED.approvable_grades, is_active = true
     RETURNING id`,
    [username, role, password_hash, limit, grades],
  );
  return id;
}

export async function removeTestUsers(ds: DataSource) {
  await ds.query(`DELETE FROM staff_user WHERE username LIKE 'test.%'`);
}
