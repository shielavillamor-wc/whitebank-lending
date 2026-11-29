import * as bcrypt from 'bcryptjs';
import { GRADES, isRateString } from '@whitebank/core';
import { DataSource } from 'typeorm';
import { SEED_APPLICANTS, SEED_PRODUCTS, SEED_STAFF } from './seed-data';

const s = (v: bigint | null | undefined) => (v === null || v === undefined ? null : v.toString());

/** Idempotent: upserts on natural keys (username, full name + DOB, product code). */
export async function seed(ds: DataSource, demoPassword: string): Promise<void> {
  for (const p of SEED_PRODUCTS) {
    const bad = GRADES.filter((g) => !isRateString(p.rateByGrade[g]));
    if (bad.length) throw new Error(`Product ${p.code}: invalid rate string for grade(s) ${bad.join(', ')} (ADR 0002 R3)`);
  }
  const passwordHash = await bcrypt.hash(demoPassword, 10);
  await ds.transaction(async (m) => {
    for (const u of SEED_STAFF) {
      await m.query(
        `INSERT INTO staff_user (username, display_name, role, password_hash, is_active, authority_limit_centavos, approvable_grades)
         VALUES ($1, $2, $3, $4, true, $5, $6)
         ON CONFLICT (username) DO UPDATE SET display_name = EXCLUDED.display_name, role = EXCLUDED.role,
           password_hash = EXCLUDED.password_hash, is_active = true,
           authority_limit_centavos = EXCLUDED.authority_limit_centavos, approvable_grades = EXCLUDED.approvable_grades`,
        [u.username, u.displayName, u.role, passwordHash, s(u.authorityLimitCentavos), u.approvableGrades ?? null],
      );
    }
    for (const a of SEED_APPLICANTS) {
      await m.query(
        `INSERT INTO applicant (full_name, date_of_birth, employer, government_id, government_id_last4,
           declared_income_centavos, verified_income_centavos, obligations_centavos, customer_since,
           bureau_file, sanctions_flag, existing_default, statement_income_centavos, disbursement_account)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (full_name, date_of_birth) DO UPDATE SET employer = EXCLUDED.employer,
           government_id = EXCLUDED.government_id, government_id_last4 = EXCLUDED.government_id_last4,
           declared_income_centavos = EXCLUDED.declared_income_centavos,
           verified_income_centavos = EXCLUDED.verified_income_centavos,
           obligations_centavos = EXCLUDED.obligations_centavos, customer_since = EXCLUDED.customer_since,
           bureau_file = EXCLUDED.bureau_file, sanctions_flag = EXCLUDED.sanctions_flag,
           existing_default = EXCLUDED.existing_default, statement_income_centavos = EXCLUDED.statement_income_centavos,
           disbursement_account = EXCLUDED.disbursement_account`,
        [a.fullName, a.dateOfBirth, a.employer, a.governmentId, a.governmentId.slice(-4),
         s(a.declaredIncomeCentavos), s(a.verifiedIncomeCentavos), s(a.obligationsCentavos), a.customerSince,
         a.bureauFile, a.sanctionsFlag, a.existingDefault, s(a.statementIncomeCentavos), a.disbursementAccount],
      );
    }
    for (const p of SEED_PRODUCTS) {
      await m.query(
        `INSERT INTO loan_product (code, name, min_amount_centavos, max_amount_centavos, min_tenor_months,
           max_tenor_months, auto_approval_limit_centavos, rate_by_grade, config_version)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, min_amount_centavos = EXCLUDED.min_amount_centavos,
           max_amount_centavos = EXCLUDED.max_amount_centavos, min_tenor_months = EXCLUDED.min_tenor_months,
           max_tenor_months = EXCLUDED.max_tenor_months, auto_approval_limit_centavos = EXCLUDED.auto_approval_limit_centavos,
           rate_by_grade = EXCLUDED.rate_by_grade, config_version = EXCLUDED.config_version`,
        [p.code, p.name, s(p.minAmountCentavos), s(p.maxAmountCentavos), p.minTenorMonths, p.maxTenorMonths,
         s(p.autoApprovalLimitCentavos), JSON.stringify(p.rateByGrade), p.configVersion],
      );
    }
  });
}
