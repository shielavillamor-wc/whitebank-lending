import Decimal from 'decimal.js';
import type { Grade } from '../roles';
import type { ScorecardWeights } from './rule-sets';
import type { BureauFileType } from './types';

export interface ScorecardInput {
  customerYears: number;
  bureauFile: BureauFileType;
  /** Existing obligations ÷ income. */
  dtiExisting: Decimal;
  existingCustomer: boolean;
  recentMissedPayment: boolean;
}

export function clampScore(raw: number, w: Pick<ScorecardWeights, 'min' | 'max'>): number {
  return Math.min(w.max, Math.max(w.min, raw));
}

export function dtiPoints(dti: Decimal, w: ScorecardWeights): number {
  for (const band of w.dtiBands) if (dti.lessThan(band.below)) return band.points;
  return w.dtiOtherwise;
}

/** Scorecard (spec "Scorecard"): integer points, clamped. */
export function score(input: ScorecardInput, w: ScorecardWeights): number {
  const raw =
    w.base +
    w.perCustomerYear * Math.min(Math.max(0, input.customerYears), w.maxCustomerYears) +
    w.bureauFile[input.bureauFile] +
    dtiPoints(input.dtiExisting, w) +
    (input.existingCustomer ? w.existingCustomer : 0) +
    (input.recentMissedPayment ? w.recentMissedPayment : 0);
  return clampScore(raw, w);
}

export function gradeOf(s: number): Grade {
  if (s >= 740) return 'A';
  if (s >= 700) return 'B';
  if (s >= 600) return 'C';
  if (s >= 560) return 'D';
  return 'E';
}

/** PD (%) = max(0.6, round_half_up((900 − score) ÷ 9) ÷ 10), as a 1-decimal string. */
export function pdOf(s: number): string {
  const pd = new Decimal(900 - s).dividedBy(9).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).dividedBy(10);
  return Decimal.max(pd, '0.6').toFixed(1);
}
