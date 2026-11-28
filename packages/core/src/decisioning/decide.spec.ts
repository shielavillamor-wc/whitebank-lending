import { decide, NOT_CHECKED } from './decide';
import { APPLICANTS, amlClear, amlDown, amlMatch, bureauDown, bureauOk, input, SEEDED_CASES } from './fixtures';
import { RULE_SETS, RuleSet } from './rule-sets';
import type { DecisionResult, RuleKey } from './types';

const v4 = RULE_SETS.v4;
const rule = (r: DecisionResult, key: RuleKey) => r.ruleResults.find((x) => x.rule === key)!;

/** Maria scores base + 186 under v4 (6 years, FULL, DTI < 0.25, customer); shift the base to hit a target score. */
const scoringAt = (target: number): RuleSet => ({ ...v4, scorecard: { ...v4.scorecard, base: target - 186 } });

describe('decide: seeded cases (design D3, specs "Decision pipeline")', () => {
  it('F1 auto-approves Maria Santos (scenario "F1 auto-approve")', () => {
    const r = decide(SEEDED_CASES.f1, v4);
    expect(r).toMatchObject({ outcome: 'APPROVE', score: 746, grade: 'A', pd: '1.7', reasonCodes: [], referralTriggers: [] });
    expect(r.terms).toEqual({ monthlyRatePct: '1.2', interestCentavos: 4_320_000n, totalRepayableCentavos: 19_320_000n });
    expect(r.metrics).toEqual({ dtiExisting: '0.1538', dtiAfterLoan: '0.2571', incomeMismatch: '0.0000' });
    expect(r.ruleResults.map((x) => x.rule)).toEqual(['age', 'sanctions', 'existing-default', 'bureau-file', 'dti-after-loan', 'income-mismatch', 'auto-approval-limit']);
    expect(r.ruleResults.every((x) => x.result === 'PASS')).toBe(true);
    expect(r).toMatchObject({ ruleSetVersion: 'v4', scorecardVersion: 'PL-Score 3.2' });
  });

  it('F2 refers Joel Reyes for a thin file in the referral band (scenario "F2 thin-file referral")', () => {
    const r = decide(SEEDED_CASES.f2, v4);
    expect(r).toMatchObject({ outcome: 'REFER', score: 610, grade: 'C', pd: '3.2', reasonCodes: ['R01', 'R06'], referralTriggers: ['R01', 'R06'] });
    expect(r.terms).toEqual({ monthlyRatePct: '1.6', interestCentavos: 11_520_000n, totalRepayableCentavos: 31_520_000n });
    expect(r.metrics.incomeMismatch).toBeNull();
    expect(rule(r, 'income-mismatch')).toEqual({ rule: 'income-mismatch', result: 'PASS', value: 'Not verified' });
    expect(rule(r, 'bureau-file')).toEqual({ rule: 'bureau-file', result: 'WARN', value: 'THIN, 1 trade line' });
  });

  it('declines Ramon Cruz on sanctions without scoring (scenario "Sanctions knockout declines without scoring")', () => {
    const r = decide(SEEDED_CASES.ramon, v4);
    expect(r).toMatchObject({ outcome: 'DECLINE', reasonCodes: ['R09'], score: null, grade: null, pd: null, terms: null });
    expect(rule(r, 'sanctions')).toEqual({ rule: 'sanctions', result: 'FAIL', value: 'Match: Synthetic sanctions list' });
    for (const k of ['dti-after-loan', 'income-mismatch', 'auto-approval-limit'] as const) {
      expect(rule(r, k)).toMatchObject({ result: 'WARN', value: NOT_CHECKED });
    }
    expect(r.metrics).toEqual({ dtiExisting: null, dtiAfterLoan: null, incomeMismatch: null });
  });

  it('refers Nico Villareal on DTI after the new loan (scenario "Debt-to-income above cap after the new loan")', () => {
    const r = decide(SEEDED_CASES.nico, v4);
    expect(r).toMatchObject({ outcome: 'REFER', score: 715, grade: 'B', reasonCodes: ['R02'] });
    expect(r.metrics.dtiAfterLoan).toBe('0.4631');
    expect(r.terms?.interestCentavos).toBe(8_400_000n);
    expect(rule(r, 'dti-after-loan')).toEqual({ rule: 'dti-after-loan', result: 'WARN', value: '46.31%' });
  });

  it('refers Liza Navarro on income mismatch (scenario "Declared vs verified income mismatch")', () => {
    const r = decide(SEEDED_CASES.liza, v4);
    expect(r).toMatchObject({ outcome: 'REFER', score: 724, reasonCodes: ['R03'] });
    expect(r.metrics.incomeMismatch).toBe('0.3281');
  });

  it('refers Maria at ₱350,000 for the auto-approval limit only (scenario "Amount above the auto-approval limit")', () => {
    const r = decide(SEEDED_CASES.maria350k, v4);
    expect(r).toMatchObject({ outcome: 'REFER', score: 746, reasonCodes: ['R05'] });
    expect(r.metrics.dtiAfterLoan).toBe('0.3947');
  });
});

describe('decide: knockouts', () => {
  it('declines ages 20 and 66 and passes 21 and 65 (scenario "Age outside 21–65")', () => {
    const at = (dob: string) => decide(input({ applicant: { ...APPLICANTS.maria, dateOfBirth: dob } }), v4);
    for (const dob of ['2006-11-29', '1960-11-28']) {
      const r = at(dob); // 20 and 66 on 2026-11-28
      expect(r).toMatchObject({ outcome: 'DECLINE', reasonCodes: ['R09'], score: null });
      expect(rule(r, 'age').result).toBe('FAIL');
    }
    expect(rule(at('2005-11-28'), 'age')).toEqual({ rule: 'age', result: 'PASS', value: '21 yrs' });
    expect(rule(at('1961-11-28'), 'age')).toEqual({ rule: 'age', result: 'PASS', value: '65 yrs' });
  });

  it('declines an existing default (scenario "Existing default")', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, bureau: bureauOk('FULL', { existingDefault: true }) }), v4);
    expect(r).toMatchObject({ outcome: 'DECLINE', reasonCodes: ['R09'], score: null });
    expect(rule(r, 'existing-default').result).toBe('FAIL');
  });
});

describe('decide: bands and triggers', () => {
  it('declines a score of 599 with R10 (scenario "Score below the decline threshold")', () => {
    const r = decide(SEEDED_CASES.f1, scoringAt(599));
    expect(r).toMatchObject({ outcome: 'DECLINE', score: 599, reasonCodes: ['R10'], referralTriggers: [] });
    expect(r.terms).not.toBeNull();
  });

  it('declines on a score reached through real v4 weights (4 years, THIN, missed payment → 599)', () => {
    const app = { ...APPLICANTS.maria, customerSince: '2022-06-01', obligationsCentavos: 2_800_000n }; // DTI 0.359 → 0 points
    const r = decide(input({ applicant: app, amountCentavos: 5_000_000n, bureau: bureauOk('THIN', { recentMissedPayment: true }) }), v4);
    expect(r).toMatchObject({ outcome: 'DECLINE', score: 599 });
    expect(r.reasonCodes).toEqual(['R01', 'R04', 'R10']);
  });

  it('refers 600 and 699 with R06 and approves 700 (scenario "Band boundaries")', () => {
    expect(decide(SEEDED_CASES.f1, scoringAt(600))).toMatchObject({ outcome: 'REFER', reasonCodes: ['R06'] });
    expect(decide(SEEDED_CASES.f1, scoringAt(699))).toMatchObject({ outcome: 'REFER', reasonCodes: ['R06'] });
    expect(decide(SEEDED_CASES.f1, scoringAt(700))).toMatchObject({ outcome: 'APPROVE', reasonCodes: [] });
  });

  it('does not trigger R05 at exactly the limit (scenario "Amount exactly at the auto-approval limit")', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, amountCentavos: 30_000_000n, tenorMonths: 36 }), v4);
    expect(r.reasonCodes).not.toContain('R05');
    expect(r.outcome).toBe('APPROVE');
    expect(decide(input({ applicant: APPLICANTS.maria, amountCentavos: 30_000_001n, tenorMonths: 36 }), v4).reasonCodes).toContain('R05');
  });

  it('adds R04 and lowers the score by 40 for a recent missed payment (scenario "Recent missed payment")', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, bureau: bureauOk('FULL', { recentMissedPayment: true }) }), v4);
    expect(r.score).toBe(706);
    expect(r).toMatchObject({ outcome: 'REFER', reasonCodes: ['R04'] });
  });

  it('flags R01 for no bureau file', () => {
    expect(decide(input({ applicant: APPLICANTS.maria, bureau: bureauOk('NONE') }), v4).reasonCodes).toContain('R01');
  });

  it('compares the DTI cap exactly: equal to the cap passes', () => {
    // Obligations 2,452,000 → existing DTI 0.3144 (+25) → score 726, grade B at 1.4%.
    // ₱120,000 / 24 → total 16,032,000 → instalment 668,000. (2,452,000 + 668,000) ÷ 7,800,000 = 0.40 exactly.
    const atCap = decide(input({ applicant: { ...APPLICANTS.maria, obligationsCentavos: 2_452_000n }, amountCentavos: 12_000_000n }), v4);
    expect(atCap.grade).toBe('B');
    expect(atCap.metrics.dtiAfterLoan).toBe('0.4000');
    expect(atCap.reasonCodes).not.toContain('R02');
    const over = decide(input({ applicant: { ...APPLICANTS.maria, obligationsCentavos: 2_452_001n }, amountCentavos: 12_000_000n }), v4);
    expect(over.reasonCodes).toContain('R02');
  });

  it('refers a zero verified income with R03 and records no ratio (scenario "Zero verified income")', () => {
    const r = decide(input({ applicant: { ...APPLICANTS.maria, verifiedIncomeCentavos: 0n } }), v4);
    expect(r.reasonCodes).toEqual(expect.arrayContaining(['R02', 'R03']));
    expect(r.metrics).toEqual({ dtiExisting: null, dtiAfterLoan: null, incomeMismatch: null });
    expect(rule(r, 'income-mismatch')).toEqual({ rule: 'income-mismatch', result: 'WARN', value: 'No verified income' });
    expect(JSON.stringify(r.ruleResults)).not.toContain('Infinity');
  });

  it('is deterministic', () => {
    expect(decide(SEEDED_CASES.f2, v4)).toEqual(decide(SEEDED_CASES.f2, v4));
  });
});

describe('decide: provider unavailable (design D3 steps 3–6, spec "Fail-safe on provider failure")', () => {
  it('refers an unscored case with R07 when the bureau is down', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, bureau: bureauDown('TIMEOUT') }), v4);
    expect(r).toMatchObject({ outcome: 'REFER', reasonCodes: ['R07'], referralTriggers: ['R07'], score: null, terms: null });
    expect(rule(r, 'existing-default')).toMatchObject({ result: 'WARN', value: NOT_CHECKED });
    expect(rule(r, 'bureau-file')).toMatchObject({ result: 'WARN', value: NOT_CHECKED });
    expect(rule(r, 'sanctions').result).toBe('PASS');
  });

  it('refers with R08 when AML is down and the case is otherwise clean', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, aml: amlDown() }), v4);
    expect(r).toMatchObject({ outcome: 'REFER', score: 746, reasonCodes: ['R08'] });
    expect(rule(r, 'sanctions')).toEqual({ rule: 'sanctions', result: 'WARN', value: NOT_CHECKED });
  });

  it('refers a 599 score with R08 and R10 when AML is down (scenario "AML outage with a low score still refers")', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, aml: amlDown() }), scoringAt(599));
    expect(r.outcome).toBe('REFER');
    expect(r.reasonCodes).toEqual(['R08', 'R10']);
    expect(rule(r, 'sanctions')).toEqual({ rule: 'sanctions', result: 'WARN', value: NOT_CHECKED });
  });

  it('refers with R07 and R08 when both are down', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, bureau: bureauDown(), aml: amlDown() }), v4);
    expect(r).toMatchObject({ outcome: 'REFER', reasonCodes: ['R07', 'R08'], score: null });
  });

  it('still declines a knockout found in available data during a bureau outage', () => {
    const r = decide(input({ applicant: APPLICANTS.ramon, bureau: bureauDown(), aml: amlMatch }), v4);
    expect(r).toMatchObject({ outcome: 'DECLINE', reasonCodes: ['R09'] });
  });

  it('still declines an existing default when only AML is down', () => {
    const r = decide(input({ applicant: APPLICANTS.maria, aml: amlDown(), bureau: bureauOk('FULL', { existingDefault: true }) }), v4);
    expect(r).toMatchObject({ outcome: 'DECLINE', reasonCodes: ['R09'] });
  });

  it('declines an out-of-range age even with both providers down', () => {
    const r = decide(input({ applicant: { ...APPLICANTS.maria, dateOfBirth: '1950-01-01' }, bureau: bureauDown(), aml: amlDown() }), v4);
    expect(r.outcome).toBe('DECLINE');
  });

  it('uses the clear AML result when available', () => {
    expect(rule(decide(input({ applicant: APPLICANTS.maria, aml: amlClear }), v4), 'sanctions')).toEqual({ rule: 'sanctions', result: 'PASS', value: 'Clear' });
  });
});
