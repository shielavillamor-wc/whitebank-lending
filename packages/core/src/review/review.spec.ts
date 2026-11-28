import { addDays } from '../age';
import { codesOf, CREDIT_DECLINE_REASONS, INFO_ITEMS, INFO_REQUEST_DUE_DAYS, OVERRIDE_REASONS } from './catalogue';
import { authorityText, checkAuthority, classifyOverride, dtiAfterLoan, OVERRIDE_THRESHOLD_CENTAVOS, priceTerms } from './rules';

const PL_RATES = { A: '1.2', B: '1.4', C: '1.6', D: '1.8', E: '2.0' } as const;
const requested = { amountCentavos: 20_000_000n, tenorMonths: 36 };
const rina = { authorityLimitCentavos: 100_000_000n, approvableGrades: ['A', 'B', 'C'] as const };

describe('review catalogues', () => {
  it('lists the items, override reasons, decline reasons and due periods', () => {
    expect(codesOf(INFO_ITEMS)).toEqual(['BANK_STATEMENTS_3M', 'CERTIFICATE_OF_EMPLOYMENT', 'INCOME_TAX_RETURN']);
    expect(codesOf(OVERRIDE_REASONS)).toEqual(['O01', 'O02', 'O03', 'O04', 'O05', 'O06']);
    expect(codesOf(CREDIT_DECLINE_REASONS)).toEqual(['D01', 'D02', 'D03']);
    expect(OVERRIDE_REASONS[5].label).toBe('Risk higher than score suggests');
    expect(INFO_REQUEST_DUE_DAYS).toEqual([3, 5]);
  });

  it('adds days across a month and year end', () => {
    expect(addDays('2026-11-28', 3)).toBe('2026-12-01');
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04');
  });
});

describe('classifyOverride', () => {
  it('classifies the F2 counter-offer as ABOVE (scenario "Above-threshold override")', () => {
    expect(classifyOverride(requested, 'COUNTER_OFFER', { amountCentavos: 12_000_000n, tenorMonths: 36 })).toEqual({ override: true, level: 'ABOVE' });
  });

  it('classifies small amount and tenor-only changes as BELOW (scenario "Below-threshold override")', () => {
    expect(classifyOverride(requested, 'COUNTER_OFFER', { amountCentavos: 16_000_000n, tenorMonths: 36 }).level).toBe('BELOW');
    expect(classifyOverride(requested, 'COUNTER_OFFER', { amountCentavos: 20_000_000n, tenorMonths: 24 }).level).toBe('BELOW');
  });

  it('puts exactly ₱50,000 above and ₱49,999.99 below (scenario "Threshold boundary")', () => {
    expect(OVERRIDE_THRESHOLD_CENTAVOS).toBe(5_000_000n);
    expect(classifyOverride(requested, 'COUNTER_OFFER', { amountCentavos: 15_000_000n, tenorMonths: 36 }).level).toBe('ABOVE');
    expect(classifyOverride(requested, 'COUNTER_OFFER', { amountCentavos: 15_000_001n, tenorMonths: 36 }).level).toBe('BELOW');
    expect(classifyOverride(requested, 'COUNTER_OFFER', { amountCentavos: 25_000_000n, tenorMonths: 36 }).level).toBe('ABOVE');
  });

  it('treats the requested terms as no override (scenario "Not an override")', () => {
    expect(classifyOverride(requested, 'APPROVE', requested)).toEqual({ override: false, level: 'NONE' });
  });

  it('treats a decline as ABOVE (scenario "Decline is an above-threshold override")', () => {
    expect(classifyOverride(requested, 'DECLINE', null)).toEqual({ override: true, level: 'ABOVE' });
  });
});

describe('pricing and affordability', () => {
  it('prices the F2 counter-offer at grade C', () => {
    expect(priceTerms(12_000_000n, 36, PL_RATES, 'C')).toEqual({
      monthlyRatePct: '1.6', interestCentavos: 6_912_000n, totalRepayableCentavos: 18_912_000n,
    });
  });

  it('computes F2 DTI on verified and on declared income, and null for zero income', () => {
    expect(dtiAfterLoan(600_000n, 5_480_000n, 18_912_000n, 36)).toBe('0.2054');
    expect(dtiAfterLoan(600_000n, 5_600_000n, 18_912_000n, 36)).toBe('0.2010');
    expect(dtiAfterLoan(600_000n, 0n, 18_912_000n, 36)).toBeNull();
  });
});

describe('authority', () => {
  it('checks the limit and the grade', () => {
    expect(checkAuthority(rina, 12_000_000n, 'C')).toBe(true);
    expect(checkAuthority(rina, 100_000_000n, 'A')).toBe(true);
    expect(checkAuthority(rina, 100_000_001n, 'A')).toBe(false);
    expect(checkAuthority(rina, 12_000_000n, 'D')).toBe(false);
    expect(checkAuthority(rina, 12_000_000n, null)).toBe(false);
    expect(checkAuthority({ authorityLimitCentavos: null, approvableGrades: ['A'] }, 1n, 'A')).toBe(false);
  });

  it('formats the 403 detail (scenario "Authority detail formats")', () => {
    expect(authorityText(rina)).toBe('This approval is above your authority (₱1,000,000.00, grades A–C).');
    expect(authorityText({ ...rina, approvableGrades: ['A', 'C'] })).toBe('This approval is above your authority (₱1,000,000.00, grades A, C).');
    expect(authorityText({ ...rina, authorityLimitCentavos: null })).toBe('This approval is above your authority (no approval limit, grades A–C).');
    expect(authorityText({ ...rina, approvableGrades: [] })).toBe('This approval is above your authority (₱1,000,000.00, grades none).');
    expect(authorityText({ authorityLimitCentavos: 10_000_000n, approvableGrades: ['B'] })).toBe('This approval is above your authority (₱100,000.00, grades B).');
  });
});
