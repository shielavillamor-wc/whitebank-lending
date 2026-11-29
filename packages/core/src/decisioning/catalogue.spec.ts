import { APPLICATION_STATUSES, CONSENT_TERMS_VERSION, OPEN_APPLICATION_STATUSES, REASON_CODES, reasonCode } from './catalogue';
import { CURRENT_RULE_SET_VERSION, RULE_SETS, ruleSet } from './rule-sets';

describe('reason-code catalogue', () => {
  it('lists R01–R10 in order with staff and borrower text', () => {
    expect(REASON_CODES.map((r) => r.code)).toEqual(['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10']);
    for (const r of REASON_CODES) {
      expect(r.staffText.length).toBeGreaterThan(0);
      expect(r.borrowerText.length).toBeGreaterThan(0);
    }
    expect(reasonCode('R01').staffText).toBe('Thin or no bureau file');
    expect(reasonCode('R09').borrowerText).toBe('Your application does not meet our lending requirements.');
  });

  it('never mentions a score in borrower wording', () => {
    for (const r of REASON_CODES) expect(r.borrowerText).not.toMatch(/score/i);
  });

  it('rejects an unknown code', () => {
    expect(() => reasonCode('R99' as never)).toThrow(RangeError);
  });
});

describe('statuses and constants', () => {
  it('defines the statuses and which are open', () => {
    expect(APPLICATION_STATUSES).toEqual([
      'SUBMITTED', 'APPROVED', 'REFERRED', 'DECLINED', 'INFO_REQUESTED', 'PENDING_APPROVAL',
      'DOCUMENTS_SIGNED', 'BOOKING_PENDING_CHECK', 'BOOKING_FAILED', 'BOOKED', 'DISBURSED',
    ]);
    expect(OPEN_APPLICATION_STATUSES).toEqual([
      'SUBMITTED', 'APPROVED', 'REFERRED', 'INFO_REQUESTED', 'PENDING_APPROVAL',
      'DOCUMENTS_SIGNED', 'BOOKING_PENDING_CHECK', 'BOOKING_FAILED', 'BOOKED',
    ]);
    expect(CONSENT_TERMS_VERSION).toBe('v3.2');
  });
});

describe('rule set v4', () => {
  it('holds the prototype parameters', () => {
    const v4 = ruleSet('v4');
    expect(CURRENT_RULE_SET_VERSION).toBe('v4');
    expect(v4).toMatchObject({ minAge: 21, maxAge: 65, dtiCap: '0.40', incomeMismatchCap: '0.15', bands: { decline: 600, approve: 700 } });
    expect(v4.scorecard).toMatchObject({
      version: 'PL-Score 3.2', base: 560, perCustomerYear: 11, maxCustomerYears: 8,
      bureauFile: { FULL: 45, THIN: 5, NONE: -10 }, dtiOtherwise: -35, existingCustomer: 30, recentMissedPayment: -40, min: 450, max: 820,
    });
    expect(v4.scorecard.dtiBands).toEqual([{ below: '0.25', points: 45 }, { below: '0.35', points: 25 }, { below: '0.45', points: 0 }]);
  });

  it('is frozen and unknown versions are rejected', () => {
    expect(Object.isFrozen(RULE_SETS.v4)).toBe(true);
    expect(() => ruleSet('v99')).toThrow(RangeError);
  });
});
