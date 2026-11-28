import type { AmlInput, BureauInput, DecisionInput } from './types';

/**
 * Test fixtures mirroring the seeded synthetic applicants (apps/api seed-data.ts) as the API
 * would assemble them on 2026-11-28. Used by unit tests only.
 */
export const DECISION_DATE = '2026-11-28';

const RETRIEVED = '2026-11-28T02:00:00.000Z';
export const bureauOk = (fileType: 'FULL' | 'THIN' | 'NONE', over: Partial<BureauInput> = {}): BureauInput =>
  ({
    available: true, provider: 'SimBureau', simulated: true, reference: 'SB-TEST',
    fileType, tradeLines: { FULL: 6, THIN: 1, NONE: 0 }[fileType],
    existingDefault: false, recentMissedPayment: false, retrievedAt: RETRIEVED, ...over,
  }) as BureauInput;
export const bureauDown = (reason: 'OUTAGE' | 'TIMEOUT' = 'OUTAGE'): BureauInput =>
  ({ available: false, provider: 'SimBureau', simulated: true, reason });
export const amlClear: AmlInput = { available: true, provider: 'SimAML', simulated: true, reference: 'SA-TEST', match: false, list: null };
export const amlMatch: AmlInput = { ...amlClear, match: true, list: 'Synthetic sanctions list' } as AmlInput;
export const amlDown = (reason: 'OUTAGE' | 'TIMEOUT' = 'OUTAGE'): AmlInput =>
  ({ available: false, provider: 'SimAML', simulated: true, reason });

export const PL = {
  code: 'PL', configVersion: 'v6', autoApprovalLimitCentavos: 30_000_000n,
  rateByGrade: { A: '1.2', B: '1.4', C: '1.6', D: '1.8', E: '2.0' },
} as const;

const applicant = (
  id: string, fullName: string, dateOfBirth: string, employer: string,
  declared: bigint, verified: bigint | null, obligations: bigint, customerSince: string | null,
) => ({ id, fullName, dateOfBirth, employer, declaredIncomeCentavos: declared, verifiedIncomeCentavos: verified, obligationsCentavos: obligations, customerSince });

export const APPLICANTS = {
  maria: applicant('a-maria', 'Maria Santos', '1995-03-14', 'Lumen Health Systems', 7_800_000n, 7_800_000n, 1_200_000n, '2020-06-01'),
  joel: applicant('a-joel', 'Joel Reyes', '1999-07-22', 'Brightline BPO Services', 5_600_000n, null, 600_000n, null),
  ramon: applicant('a-ramon', 'Ramon Cruz', '1974-05-09', 'Harborline Trading Co.', 9_000_000n, 9_000_000n, 1_000_000n, null),
  nico: applicant('a-nico', 'Nico Villareal', '1990-09-03', 'Pacific Grid Solutions', 7_000_000n, 7_000_000n, 1_850_000n, '2021-02-15'),
  liza: applicant('a-liza', 'Liza Navarro', '1992-04-18', 'Meridian Logistics Inc.', 8_500_000n, 6_400_000n, 900_000n, '2022-01-10'),
};

export function input(over: Partial<DecisionInput> & Pick<DecisionInput, 'applicant'>): DecisionInput {
  return {
    decisionDate: DECISION_DATE, amountCentavos: 15_000_000n, tenorMonths: 24,
    product: { ...PL, rateByGrade: { ...PL.rateByGrade } }, bureau: bureauOk('FULL'), aml: amlClear, ...over,
  };
}

export const SEEDED_CASES: Record<string, DecisionInput> = {
  f1: input({ applicant: APPLICANTS.maria }),
  f2: input({ applicant: APPLICANTS.joel, amountCentavos: 20_000_000n, tenorMonths: 36, bureau: bureauOk('THIN') }),
  ramon: input({ applicant: APPLICANTS.ramon, amountCentavos: 5_000_000n, tenorMonths: 12, aml: amlMatch }),
  nico: input({ applicant: APPLICANTS.nico, amountCentavos: 25_000_000n, tenorMonths: 24 }),
  liza: input({ applicant: APPLICANTS.liza, amountCentavos: 20_000_000n, tenorMonths: 24 }),
  maria350k: input({ applicant: APPLICANTS.maria, amountCentavos: 35_000_000n, tenorMonths: 24 }),
};
