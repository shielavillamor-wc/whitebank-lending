import { MigrationInterface, QueryRunner } from 'typeorm';

/** Application capture, decision records and append-only history (design D7). */
export class ApplicationsAndDecisions1764403200000 implements MigrationInterface {
  name = 'ApplicationsAndDecisions1764403200000';

  async up(q: QueryRunner): Promise<void> {
    // loan_application is empty before this release, so NOT NULL columns need no backfill.
    await q.query(`
      ALTER TABLE loan_application
        ADD COLUMN consent_credit_check boolean NOT NULL CHECK (consent_credit_check = true),
        ADD COLUMN consent_data_processing boolean NOT NULL CHECK (consent_data_processing = true),
        ADD COLUMN consent_terms boolean NOT NULL CHECK (consent_terms = true),
        ADD COLUMN terms_version text NOT NULL,
        ADD COLUMN consent_captured_at timestamptz NOT NULL,
        ADD COLUMN channel text NOT NULL CHECK (channel IN ('BACKOFFICE')),
        ADD CONSTRAINT loan_application_status_check CHECK (status IN ('SUBMITTED','APPROVED','REFERRED','DECLINED'))`);
    // Race-safe duplicate guard: one open application per applicant and product (design D6).
    await q.query(`
      CREATE UNIQUE INDEX loan_application_open_uq ON loan_application (applicant_id, product_code)
        WHERE status IN ('SUBMITTED','APPROVED','REFERRED')`);
    await q.query(`CREATE INDEX loan_application_status_idx ON loan_application (status, created_at)`);
    await q.query(`CREATE SEQUENCE application_reference_seq START 1001`);

    await q.query(`
      CREATE TABLE decision_record (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id uuid NOT NULL UNIQUE REFERENCES loan_application(id),
        outcome text NOT NULL CHECK (outcome IN ('APPROVE','REFER','DECLINE')),
        score int CHECK (score BETWEEN 0 AND 1000),
        grade text CHECK (grade IN ('A','B','C','D','E')),
        pd text,
        metrics jsonb NOT NULL,
        rule_set_version text NOT NULL,
        scorecard_version text NOT NULL,
        inputs jsonb NOT NULL,
        rule_results jsonb NOT NULL,
        referral_triggers jsonb NOT NULL,
        reason_codes text[] NOT NULL,
        terms jsonb,
        decided_at timestamptz NOT NULL DEFAULT now(),
        CHECK ((score IS NULL) = (grade IS NULL) AND (score IS NULL) = (pd IS NULL))
      )`);

    await q.query(`ALTER TABLE case_activity ADD COLUMN from_status text, ADD COLUMN to_status text`);

    // Append-only history and decisions (ADR 0004 R3). TRUNCATE is not a row event.
    await q.query(`
      CREATE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P0001';
      END
      $$`);
    for (const table of ['case_activity', 'decision_record']) {
      await q.query(`
        CREATE TRIGGER ${table}_append_only BEFORE UPDATE OR DELETE ON ${table}
          FOR EACH ROW EXECUTE FUNCTION forbid_mutation()`);
    }
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TRIGGER decision_record_append_only ON decision_record`);
    await q.query(`DROP TRIGGER case_activity_append_only ON case_activity`);
    await q.query(`DROP FUNCTION forbid_mutation()`);
    await q.query(`ALTER TABLE case_activity DROP COLUMN to_status, DROP COLUMN from_status`);
    await q.query(`DROP TABLE decision_record`);
    await q.query(`DROP SEQUENCE application_reference_seq`);
    await q.query(`DROP INDEX loan_application_status_idx`);
    await q.query(`DROP INDEX loan_application_open_uq`);
    await q.query(`
      ALTER TABLE loan_application
        DROP CONSTRAINT loan_application_status_check,
        DROP COLUMN channel,
        DROP COLUMN consent_captured_at,
        DROP COLUMN terms_version,
        DROP COLUMN consent_terms,
        DROP COLUMN consent_data_processing,
        DROP COLUMN consent_credit_check`);
  }
}
