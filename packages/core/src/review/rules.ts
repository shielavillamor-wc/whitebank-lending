import Decimal from 'decimal.js';
import { addOnInterest, formatPeso } from '../money';
import { GRADES, Grade } from '../roles';

/** An override that moves the amount by this much or more needs a second approval (prototype rule). */
export const OVERRIDE_THRESHOLD_CENTAVOS = 5_000_000n;

export type RecommendationAction = 'APPROVE' | 'COUNTER_OFFER' | 'DECLINE';
export type OverrideLevel = 'NONE' | 'BELOW' | 'ABOVE';

export interface Terms {
  amountCentavos: bigint;
  tenorMonths: number;
}

/**
 * Compares a recommendation with the requested terms (owner decision: requested terms are the
 * base). A decline is always ABOVE; an amount change of ₱50,000 or more is ABOVE; any other
 * change of amount or tenor is BELOW.
 */
export function classifyOverride(
  requested: Terms,
  action: RecommendationAction,
  recommended: Terms | null,
): { override: boolean; level: OverrideLevel } {
  if (action === 'DECLINE') return { override: true, level: 'ABOVE' };
  if (!recommended) throw new RangeError('A priced recommendation needs terms');
  const diff = recommended.amountCentavos - requested.amountCentavos;
  const abs = diff < 0n ? -diff : diff;
  if (abs >= OVERRIDE_THRESHOLD_CENTAVOS) return { override: true, level: 'ABOVE' };
  if (abs > 0n || recommended.tenorMonths !== requested.tenorMonths) return { override: true, level: 'BELOW' };
  return { override: false, level: 'NONE' };
}

export interface PricedTerms {
  monthlyRatePct: string;
  interestCentavos: bigint;
  totalRepayableCentavos: bigint;
}

/** Prices terms at the grade's monthly add-on rate (ADR 0002). */
export function priceTerms(amount: bigint, tenor: number, rateByGrade: Record<Grade, string>, grade: Grade): PricedTerms {
  const monthlyRatePct = rateByGrade[grade];
  if (monthlyRatePct === undefined) throw new RangeError(`No rate for grade ${grade}`);
  const interestCentavos = addOnInterest(amount, monthlyRatePct, tenor);
  return { monthlyRatePct, interestCentavos, totalRepayableCentavos: amount + interestCentavos };
}

/**
 * (obligations + total ÷ tenor) ÷ income, half-up to 4 places; null when income is not positive.
 * Same arithmetic as the decision engine's DTI-after-loan.
 */
export function dtiAfterLoan(obligations: bigint, income: bigint, total: bigint, tenor: number): string | null {
  if (income <= 0n) return null;
  const instalment = new Decimal(total.toString()).dividedBy(tenor);
  return new Decimal(obligations.toString()).plus(instalment).dividedBy(income.toString()).toFixed(4, Decimal.ROUND_HALF_UP);
}

export interface Approver {
  authorityLimitCentavos: bigint | null;
  approvableGrades: readonly Grade[] | null;
}

/** Personal approval authority: amount within the limit and grade in the approvable list. */
export function checkAuthority(approver: Approver, amount: bigint, grade: Grade | null): boolean {
  const limitOk = approver.authorityLimitCentavos !== null && amount <= approver.authorityLimitCentavos;
  const gradeOk = grade !== null && (approver.approvableGrades ?? []).includes(grade);
  return limitOk && gradeOk;
}

/** "A–C" for a contiguous run, "A, C" otherwise, "none" when empty. */
function gradesText(grades: readonly Grade[] | null): string {
  const sorted = [...new Set(grades ?? [])].sort((a, b) => GRADES.indexOf(a) - GRADES.indexOf(b));
  if (sorted.length === 0) return 'none';
  const contiguous = sorted.every((g, i) => i === 0 || GRADES.indexOf(g) === GRADES.indexOf(sorted[i - 1]) + 1);
  return contiguous && sorted.length > 1 ? `${sorted[0]}–${sorted[sorted.length - 1]}` : sorted.join(', ');
}

/** 403 detail for an approval above the approver's authority. */
export function authorityText(approver: Approver): string {
  const limit = approver.authorityLimitCentavos === null ? 'no approval limit' : formatPeso(approver.authorityLimitCentavos);
  return `This approval is above your authority (${limit}, grades ${gradesText(approver.approvableGrades)}).`;
}
