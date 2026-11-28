import Decimal from 'decimal.js';
import { RULE_SETS } from './rule-sets';
import { clampScore, dtiPoints, gradeOf, pdOf, score } from './scorecard';

const w = RULE_SETS.v4.scorecard;
const base = { customerYears: 0, bureauFile: 'FULL' as const, dtiExisting: new Decimal('0.10'), existingCustomer: false, recentMissedPayment: false };

describe('scorecard', () => {
  it('scores each component (scenario "Score components are deterministic")', () => {
    expect(score(base, w)).toBe(560 + 45 + 45);
    expect(score({ ...base, customerYears: 3, existingCustomer: true }, w)).toBe(650 + 33 + 30);
    expect(score({ ...base, customerYears: 12, existingCustomer: true }, w)).toBe(650 + 88 + 30); // capped at 8 years
    expect(score({ ...base, bureauFile: 'THIN' }, w)).toBe(560 + 5 + 45);
    expect(score({ ...base, bureauFile: 'NONE' }, w)).toBe(560 - 10 + 45);
    expect(score(base, w)).toBe(score(base, w));
  });

  it('applies the DTI bands with strict "below" boundaries', () => {
    expect(dtiPoints(new Decimal('0.2499'), w)).toBe(45);
    expect(dtiPoints(new Decimal('0.25'), w)).toBe(25);
    expect(dtiPoints(new Decimal('0.35'), w)).toBe(0);
    expect(dtiPoints(new Decimal('0.45'), w)).toBe(-35);
  });

  it('subtracts 40 for a recent missed payment (scenario "Recent missed payment")', () => {
    expect(score({ ...base, recentMissedPayment: true }, w)).toBe(score(base, w) - 40);
  });

  it('clamps to 450–820 on the helper (scenario "Score clamped")', () => {
    expect(clampScore(449, w)).toBe(450);
    expect(clampScore(821, w)).toBe(820);
    expect(clampScore(700, w)).toBe(700);
  });
});

describe('grades and PD', () => {
  it('grades at the boundaries (scenario "Grade boundaries")', () => {
    expect([740, 739, 700, 699, 600, 599, 560, 559].map(gradeOf)).toEqual(['A', 'B', 'B', 'C', 'C', 'D', 'D', 'E']);
  });

  it('computes PD half-up with a 0.6 floor (scenario "Probability of default")', () => {
    expect([746, 610, 820].map(pdOf)).toEqual(['1.7', '3.2', '0.9']);
    expect(pdOf(900)).toBe('0.6');
    expect(pdOf(720)).toBe('2.0');
    expect(pdOf(855)).toBe('0.6'); // round(5) ÷ 10 = 0.5 → floor
  });
});
