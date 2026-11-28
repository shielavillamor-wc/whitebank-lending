import { BureauFileType } from './types';

export interface ScorecardWeights {
  version: string;
  base: number;
  perCustomerYear: number;
  maxCustomerYears: number;
  bureauFile: Record<BureauFileType, number>;
  /** Existing debt-to-income bands, checked in order: ratio strictly below `below` scores `points`. */
  dtiBands: ReadonlyArray<{ below: string; points: number }>;
  dtiOtherwise: number;
  existingCustomer: number;
  recentMissedPayment: number;
  min: number;
  max: number;
}

export interface RuleSet {
  version: string;
  minAge: number;
  maxAge: number;
  /** Debt-to-income after the new loan must not exceed this ratio (decimal string). */
  dtiCap: string;
  /** Declared income may exceed verified income by at most this share of verified (decimal string). */
  incomeMismatchCap: string;
  /** Scored below `decline` → DECLINE R10; below `approve` → referral trigger R06. */
  bands: { decline: number; approve: number };
  scorecard: ScorecardWeights;
}

/**
 * Versioned rule sets (ADR 0004 R4): a version is never edited once used. v4 follows the
 * prototype's published rule set and scorecard PL-Score 3.2.
 */
export const RULE_SETS: Readonly<Record<string, RuleSet>> = Object.freeze({
  v4: Object.freeze({
    version: 'v4',
    minAge: 21,
    maxAge: 65,
    dtiCap: '0.40',
    incomeMismatchCap: '0.15',
    bands: Object.freeze({ decline: 600, approve: 700 }),
    scorecard: Object.freeze({
      version: 'PL-Score 3.2',
      base: 560,
      perCustomerYear: 11,
      maxCustomerYears: 8,
      bureauFile: Object.freeze({ FULL: 45, THIN: 5, NONE: -10 }),
      dtiBands: Object.freeze([
        { below: '0.25', points: 45 },
        { below: '0.35', points: 25 },
        { below: '0.45', points: 0 },
      ]),
      dtiOtherwise: -35,
      existingCustomer: 30,
      recentMissedPayment: -40,
      min: 450,
      max: 820,
    }),
  }),
});

export const CURRENT_RULE_SET_VERSION = 'v4';

export function ruleSet(version: string): RuleSet {
  const rs = RULE_SETS[version];
  if (!rs) throw new RangeError(`Unknown rule set version "${version}"`);
  return rs;
}
