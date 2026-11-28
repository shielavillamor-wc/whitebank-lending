import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createTestApp } from './app-factory';
import { resetApplications } from './helpers';

describe('append-only history and decisions (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let activityId: string;
  let decisionId: string;
  let recommendationId: string;
  let approvalId: string;

  beforeAll(async () => {
    app = await createTestApp();
    ds = app.get(DataSource);
    await resetApplications(ds);
    const [{ id: applicantId }] = await ds.query(`SELECT id FROM applicant WHERE full_name = 'Maria Santos'`);
    const [{ id: staffId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'paolo.tan'`);
    const [{ id: applicationId }] = await ds.query(
      `INSERT INTO loan_application (reference, applicant_id, product_code, product_config_version, amount_centavos, tenor_months,
         status, created_by, consent_credit_check, consent_data_processing, consent_terms, terms_version, consent_captured_at, channel)
       VALUES ('APP-0001', $1, 'PL', 'v6', 15000000, 24, 'DECLINED', $2, true, true, true, 'v3.2', now(), 'BACKOFFICE') RETURNING id`,
      [applicantId, staffId],
    );
    [{ id: activityId }] = await ds.query(
      `INSERT INTO case_activity (application_id, actor_id, actor_role, action, to_status) VALUES ($1, $2, 'LOAN_OFFICER', 'APPLICATION_SUBMITTED', 'SUBMITTED') RETURNING id`,
      [applicationId, staffId],
    );
    [{ id: decisionId }] = await ds.query(
      `INSERT INTO decision_record (application_id, outcome, metrics, rule_set_version, scorecard_version, inputs, rule_results, referral_triggers, reason_codes)
       VALUES ($1, 'DECLINE', '{}', 'v4', 'PL-Score 3.2', '{}', '[]', '[]', '{R09}') RETURNING id`,
      [applicationId],
    );
    const [{ id: approverId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'rina.aquino'`);
    [{ id: recommendationId }] = await ds.query(
      `INSERT INTO recommendation (application_id, officer_id, action, override, override_level, decline_reason, rationale)
       VALUES ($1, $2, 'DECLINE', true, 'ABOVE', 'D01', 'Income could not be verified.') RETURNING id`,
      [applicationId, staffId],
    );
    [{ id: approvalId }] = await ds.query(
      `INSERT INTO approval_decision (application_id, recommendation_id, approver_id, action, decline_reason)
       VALUES ($1, $2, $3, 'DECLINE', 'D01') RETURNING id`,
      [applicationId, recommendationId, approverId],
    );
  });
  afterAll(async () => {
    await resetApplications(ds);
    await app.close();
  });

  it('rejects UPDATE and DELETE on case_activity (scenario "Activity cannot be altered")', async () => {
    await expect(ds.query(`UPDATE case_activity SET action = 'X' WHERE id = $1`, [activityId])).rejects.toThrow(/append-only/);
    await expect(ds.query(`DELETE FROM case_activity WHERE id = $1`, [activityId])).rejects.toThrow(/append-only/);
    const [row] = await ds.query(`SELECT action FROM case_activity WHERE id = $1`, [activityId]);
    expect(row.action).toBe('APPLICATION_SUBMITTED');
  });

  it('rejects UPDATE and DELETE on decision_record (scenario "Decision record cannot be altered")', async () => {
    await expect(ds.query(`UPDATE decision_record SET outcome = 'APPROVE' WHERE id = $1`, [decisionId])).rejects.toThrow(/append-only/);
    await expect(ds.query(`DELETE FROM decision_record WHERE id = $1`, [decisionId])).rejects.toThrow(/append-only/);
    const [row] = await ds.query(`SELECT outcome FROM decision_record WHERE id = $1`, [decisionId]);
    expect(row.outcome).toBe('DECLINE');
  });

  it('rejects UPDATE and DELETE on recommendation and approval_decision (scenario "Approver decisions cannot be altered")', async () => {
    await expect(ds.query(`UPDATE recommendation SET rationale = 'Changed afterwards' WHERE id = $1`, [recommendationId])).rejects.toThrow(/append-only/);
    await expect(ds.query(`DELETE FROM recommendation WHERE id = $1`, [recommendationId])).rejects.toThrow(/append-only/);
    await expect(ds.query(`UPDATE approval_decision SET action = 'RETURN', note = 'x' WHERE id = $1`, [approvalId])).rejects.toThrow(/append-only/);
    await expect(ds.query(`DELETE FROM approval_decision WHERE id = $1`, [approvalId])).rejects.toThrow(/append-only/);
    const [row] = await ds.query(`SELECT action FROM approval_decision WHERE id = $1`, [approvalId]);
    expect(row.action).toBe('DECLINE');
  });
});
