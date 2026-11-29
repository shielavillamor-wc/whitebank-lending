import { MigrationInterface, QueryRunner } from 'typeorm';

const PREV_STATUSES = `'SUBMITTED','APPROVED','REFERRED','DECLINED','INFO_REQUESTED','PENDING_APPROVAL'`;
const NEW_STATUSES = `${PREV_STATUSES},'DOCUMENTS_SIGNED','BOOKING_PENDING_CHECK','BOOKING_FAILED','BOOKED','DISBURSED'`;
const PREV_OPEN = `'SUBMITTED','APPROVED','REFERRED','INFO_REQUESTED','PENDING_APPROVAL'`;
const NEW_OPEN = `${PREV_OPEN},'DOCUMENTS_SIGNED','BOOKING_PENDING_CHECK','BOOKING_FAILED','BOOKED'`;
const RATE = `~ '^[0-9]+([.][0-9]+)?$'`;

/** Offer, booking, loan account and the simulated core and payout stores (design D6). */
export class BookingAndDisbursement1764576000000 implements MigrationInterface {
  name = 'BookingAndDisbursement1764576000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE loan_application DROP CONSTRAINT loan_application_status_check`);
    await q.query(`ALTER TABLE loan_application ADD CONSTRAINT loan_application_status_check CHECK (status IN (${NEW_STATUSES}))`);
    await q.query(`DROP INDEX loan_application_open_uq`);
    await q.query(`CREATE UNIQUE INDEX loan_application_open_uq ON loan_application (applicant_id, product_code) WHERE status IN (${NEW_OPEN})`);

    // Synthetic, masked payout destination for the SIMULATED disbursement.
    await q.query(`ALTER TABLE applicant ADD COLUMN disbursement_account text`);

    await q.query(`
      CREATE TABLE loan_offer (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id uuid NOT NULL UNIQUE REFERENCES loan_application(id),
        amount_centavos bigint NOT NULL CHECK (amount_centavos > 0),
        tenor_months int NOT NULL CHECK (tenor_months > 0),
        monthly_rate_pct text NOT NULL CHECK (monthly_rate_pct ${RATE}),
        interest_centavos bigint NOT NULL CHECK (interest_centavos >= 0),
        total_repayable_centavos bigint NOT NULL,
        processing_fee_centavos bigint NOT NULL CHECK (processing_fee_centavos >= 0),
        net_proceeds_centavos bigint NOT NULL CHECK (net_proceeds_centavos > 0),
        instalment_centavos bigint NOT NULL CHECK (instalment_centavos > 0),
        last_instalment_centavos bigint NOT NULL CHECK (last_instalment_centavos > 0),
        effective_annual_rate_pct text NOT NULL CHECK (effective_annual_rate_pct ~ '^[0-9]+[.][0-9]{2}$'),
        late_payment_penalty text NOT NULL,
        terms_source text NOT NULL CHECK (terms_source IN ('AUTOMATED_DECISION','APPROVER_DECISION')),
        documents text[] NOT NULL CHECK (cardinality(documents) > 0),
        signature_provider text NOT NULL,
        signature_simulated boolean NOT NULL,
        envelope_reference text NOT NULL,
        signed_at timestamptz NOT NULL,
        accepted_by_simulation_of uuid NOT NULL REFERENCES staff_user(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (net_proceeds_centavos = amount_centavos - processing_fee_centavos),
        CHECK (total_repayable_centavos = amount_centavos + interest_centavos)
      )`);

    await q.query(`
      CREATE TABLE booking (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id uuid NOT NULL UNIQUE REFERENCES loan_application(id),
        core_idempotency_key text NOT NULL UNIQUE,
        disbursement_idempotency_key text NOT NULL UNIQUE,
        maker_id uuid NOT NULL REFERENCES staff_user(id),
        destination_account text NOT NULL,
        checker_id uuid REFERENCES staff_user(id),
        attempts int NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        last_error text,
        account_number text,
        payout_reference text,
        payout_amount_centavos bigint CHECK (payout_amount_centavos > 0),
        payout_destination text,
        payout_provider text,
        payout_simulated boolean,
        disbursed_at timestamptz,
        submitted_at timestamptz NOT NULL DEFAULT now(),
        checked_at timestamptz,
        CHECK (checker_id IS NULL OR checker_id <> maker_id),
        CHECK ((checker_id IS NULL) = (checked_at IS NULL)),
        CHECK (
          (payout_reference IS NULL) = (payout_amount_centavos IS NULL)
          AND (payout_amount_centavos IS NULL) = (payout_destination IS NULL)
          AND (payout_destination IS NULL) = (payout_provider IS NULL)
          AND (payout_provider IS NULL) = (payout_simulated IS NULL)
          AND (payout_simulated IS NULL) = (disbursed_at IS NULL)
        ),
        CHECK (payout_reference IS NULL OR account_number IS NOT NULL),
        CHECK (payout_destination IS NULL OR payout_destination = destination_account)
      )`);
    // Keys and the application link never change once issued.
    await q.query(`
      CREATE FUNCTION forbid_key_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.core_idempotency_key IS DISTINCT FROM OLD.core_idempotency_key
           OR NEW.disbursement_idempotency_key IS DISTINCT FROM OLD.disbursement_idempotency_key
           OR NEW.application_id IS DISTINCT FROM OLD.application_id
           OR NEW.destination_account IS DISTINCT FROM OLD.destination_account THEN
          RAISE EXCEPTION 'booking keys are immutable' USING ERRCODE = 'P0001';
        END IF;
        RETURN NEW;
      END
      $$`);
    await q.query(`CREATE TRIGGER booking_keys_immutable BEFORE UPDATE ON booking FOR EACH ROW EXECUTE FUNCTION forbid_key_change()`);

    await q.query(`
      CREATE TABLE loan_account (
        account_number text PRIMARY KEY,
        application_id uuid NOT NULL UNIQUE REFERENCES loan_application(id),
        booking_id uuid NOT NULL UNIQUE REFERENCES booking(id),
        principal_centavos bigint NOT NULL CHECK (principal_centavos > 0),
        interest_centavos bigint NOT NULL CHECK (interest_centavos >= 0),
        total_repayable_centavos bigint NOT NULL,
        tenor_months int NOT NULL CHECK (tenor_months > 0),
        monthly_rate_pct text NOT NULL CHECK (monthly_rate_pct ${RATE}),
        disbursement_date date NOT NULL,
        first_due_date date NOT NULL,
        maturity_date date NOT NULL,
        provider text NOT NULL,
        simulated boolean NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (total_repayable_centavos = principal_centavos + interest_centavos),
        CHECK (first_due_date > disbursement_date AND maturity_date >= first_due_date)
      )`);
    await q.query(`
      CREATE TABLE repayment_instalment (
        account_number text NOT NULL REFERENCES loan_account(account_number),
        number int NOT NULL CHECK (number > 0),
        due_date date NOT NULL,
        principal_centavos bigint NOT NULL CHECK (principal_centavos >= 0),
        interest_centavos bigint NOT NULL CHECK (interest_centavos >= 0),
        total_centavos bigint NOT NULL,
        PRIMARY KEY (account_number, number),
        CHECK (total_centavos = principal_centavos + interest_centavos)
      )`);
    for (const table of ['loan_offer', 'loan_account', 'repayment_instalment']) {
      await q.query(`CREATE TRIGGER ${table}_append_only BEFORE UPDATE OR DELETE ON ${table} FOR EACH ROW EXECUTE FUNCTION forbid_mutation()`);
    }

    // SIMULATED external systems' own stores (core banking and payouts). Lending code never reads them.
    await q.query(`CREATE SEQUENCE sim_core_account_seq START 1201`);
    await q.query(`
      CREATE TABLE sim_core_account (
        idempotency_key text PRIMARY KEY,
        account_number text NOT NULL UNIQUE,
        request jsonb NOT NULL,
        schedule jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`
      CREATE TABLE sim_payout (
        idempotency_key text PRIMARY KEY,
        payout_reference text NOT NULL UNIQUE,
        request jsonb NOT NULL,
        disbursed_at timestamptz NOT NULL DEFAULT now()
      )`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE sim_payout`);
    await q.query(`DROP TABLE sim_core_account`);
    await q.query(`DROP SEQUENCE sim_core_account_seq`);
    await q.query(`DROP TABLE repayment_instalment`);
    await q.query(`DROP TABLE loan_account`);
    await q.query(`DROP TABLE booking`);
    await q.query(`DROP FUNCTION forbid_key_change()`);
    await q.query(`DROP TABLE loan_offer`);
    await q.query(`ALTER TABLE applicant DROP COLUMN disbursement_account`);
    await q.query(`DROP INDEX loan_application_open_uq`);
    await q.query(`CREATE UNIQUE INDEX loan_application_open_uq ON loan_application (applicant_id, product_code) WHERE status IN (${PREV_OPEN})`);
    await q.query(`ALTER TABLE loan_application DROP CONSTRAINT loan_application_status_check`);
    await q.query(`ALTER TABLE loan_application ADD CONSTRAINT loan_application_status_check CHECK (status IN (${PREV_STATUSES}))`);
  }
}
