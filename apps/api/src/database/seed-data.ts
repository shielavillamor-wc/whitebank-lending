import { Grade, Role } from '@whitebank/core';
import { BureauFile } from './entities/applicant.entity';

/**
 * Synthetic demo data only. Names follow the PRD example flows; every attribute is invented.
 * Dates of birth keep the stated ages from 2026-11-28 through Demo Day (2026-12-11).
 */
export const SEED_STAFF: Array<{
  username: string; displayName: string; role: Role;
  authorityLimitCentavos?: bigint; approvableGrades?: Grade[];
}> = [
  { username: 'paolo.tan', displayName: 'Paolo Tan', role: Role.LOAN_OFFICER },
  {
    username: 'rina.aquino', displayName: 'Rina Aquino', role: Role.APPROVER,
    authorityLimitCentavos: 100_000_000n, approvableGrades: ['A', 'B', 'C'],
  },
  { username: 'marco.bautista', displayName: 'Marco Bautista', role: Role.LOAN_OPERATIONS },
  { username: 'ella.reyes', displayName: 'Ella Reyes', role: Role.LOAN_OPS_SUPERVISOR },
  { username: 'diane.yu', displayName: 'Diane Yu', role: Role.COMPLIANCE },
];

export const SEED_APPLICANTS: Array<{
  fullName: string; dateOfBirth: string; employer: string; governmentId: string;
  declaredIncomeCentavos: bigint; verifiedIncomeCentavos: bigint | null; obligationsCentavos: bigint;
  /** Synthetic bank-statement salary for the SIMULATED statement analysis. */
  statementIncomeCentavos: bigint | null;
  /** Synthetic, masked savings account for the SIMULATED payout. */
  disbursementAccount: string;
  customerSince: string | null; bureauFile: BureauFile; sanctionsFlag: boolean; existingDefault: boolean;
}> = [
  { // F1: auto-approve
    fullName: 'Maria Santos', dateOfBirth: '1995-03-14', employer: 'Lumen Health Systems', governmentId: 'PSN-4821-7730-1552',
    declaredIncomeCentavos: 7_800_000n, verifiedIncomeCentavos: 7_800_000n, obligationsCentavos: 1_200_000n,
    disbursementAccount: 'Synthetic Savings ••4410', statementIncomeCentavos: 7_800_000n,
    customerSince: '2020-06-01', bureauFile: 'FULL', sanctionsFlag: false, existingDefault: false,
  },
  { // F2: thin file referral
    fullName: 'Joel Reyes', dateOfBirth: '1999-07-22', employer: 'Brightline BPO Services', governmentId: 'PSN-6604-2198-3307',
    declaredIncomeCentavos: 5_600_000n, verifiedIncomeCentavos: null, obligationsCentavos: 600_000n,
    disbursementAccount: 'Synthetic Savings ••7735', statementIncomeCentavos: 5_480_000n,
    customerSince: null, bureauFile: 'THIN', sanctionsFlag: false, existingDefault: false,
  },
  { // F6: sanctions knockout
    fullName: 'Ramon Cruz', dateOfBirth: '1974-05-09', employer: 'Harborline Trading Co.', governmentId: 'PSN-1187-5543-9021',
    declaredIncomeCentavos: 9_000_000n, verifiedIncomeCentavos: 9_000_000n, obligationsCentavos: 1_000_000n,
    disbursementAccount: 'Synthetic Savings ••2290', statementIncomeCentavos: 9_000_000n,
    customerSince: null, bureauFile: 'FULL', sanctionsFlag: true, existingDefault: false,
  },
  { // DTI above cap referral
    fullName: 'Nico Villareal', dateOfBirth: '1990-09-03', employer: 'Pacific Grid Solutions', governmentId: 'PSN-3359-8801-4476',
    declaredIncomeCentavos: 7_000_000n, verifiedIncomeCentavos: 7_000_000n, obligationsCentavos: 1_850_000n,
    disbursementAccount: 'Synthetic Savings ••5518', statementIncomeCentavos: 7_000_000n,
    customerSince: '2021-02-15', bureauFile: 'FULL', sanctionsFlag: false, existingDefault: false,
  },
  { // F3: declared vs verified income mismatch
    fullName: 'Liza Navarro', dateOfBirth: '1992-04-18', employer: 'Meridian Logistics Inc.', governmentId: 'PSN-7742-0315-6688',
    declaredIncomeCentavos: 8_500_000n, verifiedIncomeCentavos: 6_400_000n, obligationsCentavos: 900_000n,
    disbursementAccount: 'Synthetic Savings ••6603', statementIncomeCentavos: 6_400_000n,
    customerSince: '2022-01-10', bureauFile: 'FULL', sanctionsFlag: false, existingDefault: false,
  },
];

export const SEED_PRODUCTS = [
  {
    code: 'PL', name: 'Personal Loan',
    minAmountCentavos: 2_000_000n, maxAmountCentavos: 50_000_000n,
    minTenorMonths: 6, maxTenorMonths: 36,
    autoApprovalLimitCentavos: 30_000_000n,
    rateByGrade: { A: '1.2', B: '1.4', C: '1.6', D: '1.8', E: '2.0' } as Record<Grade, string>,
    configVersion: 'v6',
  },
];
