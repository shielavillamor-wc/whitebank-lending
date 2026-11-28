import { MigrationInterface, QueryRunner } from 'typeorm';

export class Foundation1764316800000 implements MigrationInterface {
  name = 'Foundation1764316800000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE staff_user (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        username text NOT NULL UNIQUE,
        display_name text NOT NULL,
        role text NOT NULL CHECK (role IN ('LOAN_OFFICER','APPROVER','LOAN_OPERATIONS','LOAN_OPS_SUPERVISOR','COMPLIANCE')),
        password_hash text NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        authority_limit_centavos bigint CHECK (authority_limit_centavos >= 0),
        approvable_grades text[]
      )`);
    await q.query(`
      CREATE TABLE applicant (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        full_name text NOT NULL,
        date_of_birth date NOT NULL,
        employer text NOT NULL,
        government_id text NOT NULL,
        government_id_last4 varchar(4) NOT NULL,
        declared_income_centavos bigint NOT NULL CHECK (declared_income_centavos >= 0),
        verified_income_centavos bigint CHECK (verified_income_centavos >= 0),
        obligations_centavos bigint NOT NULL CHECK (obligations_centavos >= 0),
        customer_since date,
        bureau_file text NOT NULL CHECK (bureau_file IN ('FULL','THIN','NONE')),
        sanctions_flag boolean NOT NULL DEFAULT false,
        existing_default boolean NOT NULL DEFAULT false,
        UNIQUE (full_name, date_of_birth)
      )`);
    await q.query(`
      CREATE TABLE loan_product (
        code text PRIMARY KEY,
        name text NOT NULL,
        min_amount_centavos bigint NOT NULL CHECK (min_amount_centavos > 0),
        max_amount_centavos bigint NOT NULL,
        min_tenor_months int NOT NULL CHECK (min_tenor_months > 0),
        max_tenor_months int NOT NULL,
        auto_approval_limit_centavos bigint NOT NULL,
        rate_by_grade jsonb NOT NULL CHECK (
          jsonb_typeof(rate_by_grade) = 'object'
          AND rate_by_grade ?& array['A','B','C','D','E']
          AND NOT jsonb_path_exists(rate_by_grade, '$.keyvalue() ? (!(@.key like_regex "^[A-E]$"))')
          AND NOT jsonb_path_exists(rate_by_grade, '$.* ? (@.type() != "string" || !(@ like_regex "^[0-9]+([.][0-9]+)?$"))')
        ),
        config_version text NOT NULL,
        CHECK (max_amount_centavos >= min_amount_centavos),
        CHECK (max_tenor_months >= min_tenor_months),
        CHECK (auto_approval_limit_centavos BETWEEN 0 AND max_amount_centavos)
      )`);
    await q.query(`
      CREATE TABLE loan_application (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        reference text NOT NULL UNIQUE,
        applicant_id uuid NOT NULL REFERENCES applicant(id),
        product_code text NOT NULL REFERENCES loan_product(code),
        product_config_version text NOT NULL,
        amount_centavos bigint NOT NULL CHECK (amount_centavos > 0),
        tenor_months int NOT NULL CHECK (tenor_months > 0),
        status text NOT NULL,
        created_by uuid NOT NULL REFERENCES staff_user(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        version int NOT NULL DEFAULT 1
      )`);
    await q.query(`
      CREATE TABLE case_activity (
        id bigserial PRIMARY KEY,
        application_id uuid NOT NULL REFERENCES loan_application(id),
        actor_id uuid REFERENCES staff_user(id),
        actor_role text NOT NULL,
        action text NOT NULL,
        detail jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`CREATE INDEX case_activity_application_idx ON case_activity (application_id, created_at)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE case_activity`);
    await q.query(`DROP TABLE loan_application`);
    await q.query(`DROP TABLE loan_product`);
    await q.query(`DROP TABLE applicant`);
    await q.query(`DROP TABLE staff_user`);
  }
}
