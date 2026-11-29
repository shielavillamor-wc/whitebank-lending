import { addMonths } from '../age';
import { addOnInterest } from '../money';
import { approvedTerms, buildSchedule, effectiveAnnualRate, processingFee, reconcile } from './money';

const F1 = { principal: 15_000_000n, interest: 4_320_000n, tenor: 24, disbursementDate: '2026-11-28' };
const F2 = { principal: 12_000_000n, interest: 6_912_000n, tenor: 36, disbursementDate: '2026-11-28' };

describe('processingFee (ADR 0002 R5)', () => {
  it('rounds half-up to the whole peso (scenario "Fee rounding")', () => {
    expect(processingFee(2_002_500n)).toBe(40_100n); // ₱400.50 → ₱401
    expect(processingFee(2_007_500n)).toBe(40_200n); // ₱401.50 → ₱402
    expect(processingFee(2_002_450n)).toBe(40_000n); // ₱400.49 → ₱400
  });

  it('gives the F1 and F2 fees and net proceeds (scenarios "F1 disclosure", "F2 disclosure")', () => {
    expect(processingFee(15_000_000n)).toBe(300_000n);
    expect(15_000_000n - processingFee(15_000_000n)).toBe(14_700_000n);
    expect(processingFee(12_000_000n)).toBe(240_000n);
    expect(12_000_000n - processingFee(12_000_000n)).toBe(11_760_000n);
  });
});

describe('addMonths', () => {
  it('clamps to month end, counting from the original day (scenario "Month-end due dates")', () => {
    expect([1, 2, 3].map((n) => addMonths('2027-01-31', n))).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
    expect(addMonths('2027-12-31', 2)).toBe('2028-02-29'); // leap year
    expect(addMonths('2026-11-28', 24)).toBe('2028-11-28');
  });
});

describe('buildSchedule (ADR 0002 R4)', () => {
  it('builds the F1 schedule (scenario "F1 schedule")', () => {
    const rows = buildSchedule(F1);
    expect(rows).toHaveLength(24);
    for (const r of rows) expect(r).toMatchObject({ totalCentavos: 805_000n, principalCentavos: 625_000n, interestCentavos: 180_000n });
    expect(rows[0].dueDate).toBe('2026-12-28');
    expect(rows[23].dueDate).toBe('2028-11-28');
    expect(reconcile(rows, F1.principal, F1.interest)).toEqual({
      principalCentavos: 15_000_000n, interestCentavos: 4_320_000n, totalCentavos: 19_320_000n, reconciled: true,
    });
  });

  it('puts the remainder in the last F2 row (scenario "F2 schedule absorbs the remainder")', () => {
    const rows = buildSchedule(F2);
    for (const r of rows.slice(0, 35)) expect(r).toMatchObject({ totalCentavos: 525_333n, principalCentavos: 333_333n, interestCentavos: 192_000n });
    expect(rows[35]).toMatchObject({ totalCentavos: 525_345n, principalCentavos: 333_345n, interestCentavos: 192_000n });
    expect(reconcile(rows, F2.principal, F2.interest)).toMatchObject({ totalCentavos: 18_912_000n, reconciled: true });
  });

  it('reconciles every row and column across amounts, rates and tenors', () => {
    for (const principal of [2_000_000n, 2_000_001n, 12_345_678n, 33_333_333n, 50_000_000n]) {
      for (const rate of ['1.2', '1.4', '1.6', '1.8', '2.0']) {
        for (const tenor of [6, 7, 13, 24, 35, 36]) {
          const interest = addOnInterest(principal, rate, tenor);
          const rows = buildSchedule({ principal, interest, tenor, disbursementDate: '2026-01-31' });
          expect(reconcile(rows, principal, interest).reconciled).toBe(true);
          for (const r of rows.slice(0, -1)) expect(r.totalCentavos).toBe((principal + interest) / BigInt(tenor));
        }
      }
    }
  });

  it('detects a schedule that is off by one centavo', () => {
    const rows = buildSchedule(F1);
    rows[0] = { ...rows[0], interestCentavos: rows[0].interestCentavos + 1n, totalCentavos: rows[0].totalCentavos + 1n };
    expect(reconcile(rows, F1.principal, F1.interest).reconciled).toBe(false);
  });

  it('rejects invalid input', () => {
    expect(() => buildSchedule({ ...F1, tenor: 0 })).toThrow(RangeError);
    expect(() => buildSchedule({ ...F1, principal: 0n })).toThrow(RangeError);
  });
});

describe('effectiveAnnualRate', () => {
  it('gives 31.57 for F1 and 39.83 for F2 (scenarios "F1 disclosure", "F2 disclosure")', () => {
    expect(effectiveAnnualRate(14_700_000n, buildSchedule(F1))).toBe('31.57');
    expect(effectiveAnnualRate(11_760_000n, buildSchedule(F2))).toBe('39.83');
  });

  it('fails loudly outside the supported range', () => {
    expect(() => effectiveAnnualRate(100n, [{ totalCentavos: 1_000n }])).toThrow(/above 20% a month/);
    expect(() => effectiveAnnualRate(2_000n, [{ totalCentavos: 1_000n }])).toThrow(/exceed the total repaid/);
  });

  it('gives 0.00 when net proceeds equal the total repaid', () => {
    expect(effectiveAnnualRate(1_200n, [{ totalCentavos: 600n }, { totalCentavos: 600n }])).toBe('0.00');
  });
});

describe('approvedTerms', () => {
  const autoDecision = { outcome: 'APPROVE', grade: 'A' as const, terms: { monthlyRatePct: '1.2', interestCentavos: '4320000', totalRepayableCentavos: '19320000' } };

  it('uses the automated decision for an auto-approved case (scenario "Terms of an auto-approved application")', () => {
    expect(approvedTerms({ requested: { amountCentavos: 15_000_000n, tenorMonths: 24 }, decision: autoDecision, latestApproval: null })).toEqual({
      amountCentavos: 15_000_000n, tenorMonths: 24, monthlyRatePct: '1.2', interestCentavos: 4_320_000n, totalRepayableCentavos: 19_320_000n,
      termsSource: 'AUTOMATED_DECISION',
    });
  });

  it('uses the latest approver decision (scenario "Terms of an approver-approved application")', () => {
    const refer = { outcome: 'REFER', grade: 'C' as const, terms: { monthlyRatePct: '1.6', interestCentavos: '11520000', totalRepayableCentavos: '31520000' } };
    const approval = { action: 'APPROVE', amountCentavos: 12_000_000n, tenorMonths: 36, monthlyRatePct: '1.6', interestCentavos: 6_912_000n, totalRepayableCentavos: 18_912_000n };
    expect(approvedTerms({ requested: { amountCentavos: 20_000_000n, tenorMonths: 36 }, decision: refer, latestApproval: approval })).toEqual({
      amountCentavos: 12_000_000n, tenorMonths: 36, monthlyRatePct: '1.6', interestCentavos: 6_912_000n, totalRepayableCentavos: 18_912_000n,
      termsSource: 'APPROVER_DECISION',
    });
  });

  it('throws when nothing approved the application', () => {
    expect(() => approvedTerms({ requested: { amountCentavos: 1n, tenorMonths: 6 }, decision: { ...autoDecision, outcome: 'REFER' }, latestApproval: null })).toThrow(RangeError);
  });
});
