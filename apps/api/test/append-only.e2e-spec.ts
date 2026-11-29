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

  describe('booking records (scenarios "Offer cannot be altered", "Loan account cannot be altered")', () => {
    let offerId: string;
    let bookingId: string;
    const account = 'LN-2026-9999';

    beforeAll(async () => {
      const [{ id: applicantId }] = await ds.query(`SELECT id FROM applicant WHERE full_name = 'Liza Navarro'`);
      const [{ id: makerId }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'marco.bautista'`);
      const [{ id: appId }] = await ds.query(
        `INSERT INTO loan_application (reference, applicant_id, product_code, product_config_version, amount_centavos, tenor_months,
           status, created_by, consent_credit_check, consent_data_processing, consent_terms, terms_version, consent_captured_at, channel)
         VALUES ('APP-0002', $1, 'PL', 'v6', 15000000, 24, 'DISBURSED', $2, true, true, true, 'v3.2', now(), 'BACKOFFICE') RETURNING id`,
        [applicantId, makerId],
      );
      [{ id: offerId }] = await ds.query(
        `INSERT INTO loan_offer (application_id, amount_centavos, tenor_months, monthly_rate_pct, interest_centavos, total_repayable_centavos,
           processing_fee_centavos, net_proceeds_centavos, instalment_centavos, last_instalment_centavos, effective_annual_rate_pct,
           late_payment_penalty, terms_source, documents, signature_provider, signature_simulated, envelope_reference, signed_at, accepted_by_simulation_of)
         VALUES ($1, 15000000, 24, '1.2', 4320000, 19320000, 300000, 14700000, 805000, 805000, '31.57', '3% of amount due per month',
           'AUTOMATED_DECISION', '{LOAN_AGREEMENT}', 'SimESign', true, 'ENV-1', now(), $2) RETURNING id`,
        [appId, makerId],
      );
      [{ id: bookingId }] = await ds.query(
        `INSERT INTO booking (application_id, core_idempotency_key, disbursement_idempotency_key, maker_id, destination_account, account_number)
         VALUES ($1, 'bk-APP-0002-aaaaaaaa', 'db-APP-0002-aaaaaaaa', $2, 'Synthetic Savings ••6603', $3) RETURNING id`,
        [appId, makerId, account],
      );
      await ds.query(
        `INSERT INTO loan_account (account_number, application_id, booking_id, principal_centavos, interest_centavos, total_repayable_centavos,
           tenor_months, monthly_rate_pct, disbursement_date, first_due_date, maturity_date, provider, simulated)
         VALUES ($1, $2, $3, 15000000, 4320000, 19320000, 24, '1.2', '2026-11-28', '2026-12-28', '2028-11-28', 'SimCore', true)`,
        [account, appId, bookingId],
      );
      await ds.query(
        `INSERT INTO repayment_instalment (account_number, number, due_date, principal_centavos, interest_centavos, total_centavos)
         VALUES ($1, 1, '2026-12-28', 625000, 180000, 805000)`,
        [account],
      );
    });

    it('rejects UPDATE and DELETE on loan_offer', async () => {
      await expect(ds.query(`UPDATE loan_offer SET effective_annual_rate_pct = '1.00' WHERE id = $1`, [offerId])).rejects.toThrow(/append-only/);
      await expect(ds.query(`DELETE FROM loan_offer WHERE id = $1`, [offerId])).rejects.toThrow(/append-only/);
    });

    it('rejects UPDATE and DELETE on loan_account and repayment_instalment, and booking key changes', async () => {
      await expect(ds.query(`UPDATE loan_account SET principal_centavos = 1 WHERE account_number = $1`, [account])).rejects.toThrow(/append-only/);
      await expect(ds.query(`DELETE FROM loan_account WHERE account_number = $1`, [account])).rejects.toThrow(/append-only/);
      await expect(ds.query(`UPDATE repayment_instalment SET total_centavos = 1 WHERE account_number = $1`, [account])).rejects.toThrow(/append-only/);
      await expect(ds.query(`DELETE FROM repayment_instalment WHERE account_number = $1`, [account])).rejects.toThrow(/append-only/);
      await expect(ds.query(`UPDATE booking SET core_idempotency_key = 'bk-other' WHERE id = $1`, [bookingId])).rejects.toThrow(/immutable/);
      await expect(ds.query(`UPDATE booking SET disbursement_idempotency_key = 'db-other' WHERE id = $1`, [bookingId])).rejects.toThrow(/immutable/);
      await expect(ds.query(`UPDATE booking SET destination_account = 'elsewhere' WHERE id = $1`, [bookingId])).rejects.toThrow(/immutable/);
      // Other booking columns stay mutable through the booking actions.
      await ds.query(`UPDATE booking SET attempts = attempts + 1 WHERE id = $1`, [bookingId]);
    });
  });
});
