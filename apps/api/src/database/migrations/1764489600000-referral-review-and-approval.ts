import { MigrationInterface, QueryRunner } from 'typeorm';

const OLD_STATUSES = `'SUBMITTED','APPROVED','REFERRED','DECLINED'`;
const NEW_STATUSES = `'SUBMITTED','APPROVED','REFERRED','DECLINED','INFO_REQUESTED','PENDING_APPROVAL'`;
const OLD_OPEN = `'SUBMITTED','APPROVED','REFERRED'`;
const NEW_OPEN = `'SUBMITTED','APPROVED','REFERRED','INFO_REQUESTED','PENDING_APPROVAL'`;

/** Referral review and approval (design D5). */
export class ReferralReviewAndApproval1764489600000 implements MigrationInterface {
  name = 'ReferralReviewAndApproval1764489600000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE loan_application DROP CONSTRAINT loan_application_status_check`);
    await q.query(`ALTER TABLE loan_application ADD CONSTRAINT loan_application_status_check CHECK (status IN (${NEW_STATUSES}))`);
    await q.query(`DROP INDEX loan_application_open_uq`);
    await q.query(`CREATE UNIQUE INDEX loan_application_open_uq ON loan_application (applicant_id, product_code) WHERE status IN (${NEW_OPEN})`);

    // Synthetic input for the SIMULATED statement analysis (design D4).
    await q.query(`ALTER TABLE applicant ADD COLUMN statement_income_centavos bigint CHECK (statement_income_centavos >= 0)`);

    await q.query(`
      CREATE TABLE info_request (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id uuid NOT NULL REFERENCES loan_application(id),
        items text[] NOT NULL CHECK (cardinality(items) > 0),
        message text,
        due_date date NOT NULL,
        status text NOT NULL CHECK (status IN ('OPEN','FULFILLED')),
        requested_by uuid NOT NULL REFERENCES staff_user(id),
        requested_at timestamptz NOT NULL DEFAULT now(),
        fulfilled_at timestamptz,
        analysis jsonb,
        CHECK ((status = 'FULFILLED') = (fulfilled_at IS NOT NULL))
      )`);
    await q.query(`CREATE UNIQUE INDEX info_request_one_open_uq ON info_request (application_id) WHERE status = 'OPEN'`);

    const terms = `
        amount_centavos bigint CHECK (amount_centavos > 0),
        tenor_months int CHECK (tenor_months > 0),
        monthly_rate_pct text CHECK (monthly_rate_pct ~ '^[0-9]+([.][0-9]+)?$'),
        interest_centavos bigint CHECK (interest_centavos >= 0),
        total_repayable_centavos bigint CHECK (total_repayable_centavos > 0)`;
    const termsAllOrNone = (cond: string) => `CHECK (
        (${cond}) = (amount_centavos IS NOT NULL AND tenor_months IS NOT NULL AND monthly_rate_pct IS NOT NULL
                     AND interest_centavos IS NOT NULL AND total_repayable_centavos IS NOT NULL)
        AND (amount_centavos IS NULL) = (tenor_months IS NULL) AND (tenor_months IS NULL) = (monthly_rate_pct IS NULL)
        AND (monthly_rate_pct IS NULL) = (interest_centavos IS NULL) AND (interest_centavos IS NULL) = (total_repayable_centavos IS NULL))`;

    await q.query(`
      CREATE TABLE recommendation (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id uuid NOT NULL REFERENCES loan_application(id),
        officer_id uuid NOT NULL REFERENCES staff_user(id),
        action text NOT NULL CHECK (action IN ('APPROVE','COUNTER_OFFER','DECLINE')),
        ${terms},
        dti_after_loan text CHECK (dti_after_loan ~ '^[0-9]+[.][0-9]{4}$'),
        override boolean NOT NULL,
        override_level text NOT NULL CHECK (override_level IN ('NONE','BELOW','ABOVE')),
        override_reason text CHECK (override_reason IN ('O01','O02','O03','O04','O05','O06')),
        decline_reason text CHECK (decline_reason IN ('D01','D02','D03')),
        rationale text NOT NULL CHECK (length(rationale) >= 10),
        created_at timestamptz NOT NULL DEFAULT now(),
        ${termsAllOrNone(`action <> 'DECLINE'`)},
        CHECK ((action = 'DECLINE') = (decline_reason IS NOT NULL)),
        CHECK (override = (override_level <> 'NONE')),
        CHECK (action <> 'DECLINE' OR override_level = 'ABOVE'),
        CHECK ((override_reason IS NULL) = (action = 'DECLINE' OR override_level = 'NONE'))
      )`);
    await q.query(`CREATE INDEX recommendation_application_idx ON recommendation (application_id, created_at, id)`);

    await q.query(`
      CREATE TABLE approval_decision (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id uuid NOT NULL REFERENCES loan_application(id),
        recommendation_id uuid NOT NULL REFERENCES recommendation(id),
        approver_id uuid NOT NULL REFERENCES staff_user(id),
        action text NOT NULL CHECK (action IN ('APPROVE','DECLINE','RETURN')),
        decline_reason text CHECK (decline_reason IN ('D01','D02','D03')),
        note text,
        override_acknowledged boolean NOT NULL DEFAULT false,
        second_approval_of_override boolean NOT NULL DEFAULT false,
        ${terms},
        created_at timestamptz NOT NULL DEFAULT now(),
        ${termsAllOrNone(`action = 'APPROVE'`)},
        CHECK ((action = 'DECLINE') = (decline_reason IS NOT NULL)),
        CHECK (action <> 'RETURN' OR note IS NOT NULL),
        CHECK (NOT second_approval_of_override OR (action = 'APPROVE' AND override_acknowledged))
      )`);
    await q.query(`CREATE INDEX approval_decision_application_idx ON approval_decision (application_id, created_at, id)`);

    for (const table of ['recommendation', 'approval_decision']) {
      await q.query(`
        CREATE TRIGGER ${table}_append_only BEFORE UPDATE OR DELETE ON ${table}
          FOR EACH ROW EXECUTE FUNCTION forbid_mutation()`);
    }
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE approval_decision`);
    await q.query(`DROP TABLE recommendation`);
    await q.query(`DROP TABLE info_request`);
    await q.query(`ALTER TABLE applicant DROP COLUMN statement_income_centavos`);
    await q.query(`DROP INDEX loan_application_open_uq`);
    await q.query(`CREATE UNIQUE INDEX loan_application_open_uq ON loan_application (applicant_id, product_code) WHERE status IN (${OLD_OPEN})`);
    await q.query(`ALTER TABLE loan_application DROP CONSTRAINT loan_application_status_check`);
    await q.query(`ALTER TABLE loan_application ADD CONSTRAINT loan_application_status_check CHECK (status IN (${OLD_STATUSES}))`);
  }
}
