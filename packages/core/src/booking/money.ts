import Decimal from 'decimal.js';
import { addMonths } from '../age';
import type { Grade } from '../roles';

/** Processing fee as a percentage of the principal (prototype; a constant until fees are product config). */
export const PROCESSING_FEE_PCT = '2';
/** Display-only late-payment text from the prototype's disclosure statement. No penalty is computed. */
export const LATE_PAYMENT_PENALTY = '3% of amount due per month';
export const LOAN_DOCUMENTS = ['LOAN_AGREEMENT', 'DISCLOSURE_STATEMENT', 'PROMISSORY_NOTE'] as const;
export type LoanDocument = (typeof LOAN_DOCUMENTS)[number];

/** ADR 0002 R5: fee = principal × 2%, rounded once half-up to the whole peso, in centavos. */
export function processingFee(principal: bigint, pct: string = PROCESSING_FEE_PCT): bigint {
  const pesos = new Decimal(principal.toString()).times(pct).dividedBy(100).dividedBy(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return BigInt(pesos.times(100).toFixed(0));
}

export interface ScheduleRow {
  number: number;
  dueDate: string;
  principalCentavos: bigint;
  interestCentavos: bigint;
  totalCentavos: bigint;
}

/**
 * ADR 0002 R4: instalment = floor(total ÷ n), the last row takes the remainder; each row's interest
 * = floor(interest ÷ n), the last row takes the remainder; principal = instalment − interest.
 * Due dates are one month apart from the disbursement date, clamped to month end.
 */
export function buildSchedule(input: { principal: bigint; interest: bigint; tenor: number; disbursementDate: string }): ScheduleRow[] {
  const { principal, interest, tenor, disbursementDate } = input;
  if (!Number.isInteger(tenor) || tenor <= 0) throw new RangeError('tenor must be a positive integer');
  if (principal <= 0n || interest < 0n) throw new RangeError('principal must be positive and interest non-negative');
  const n = BigInt(tenor);
  const total = principal + interest;
  const base = total / n;
  const interestBase = interest / n;
  const rows: ScheduleRow[] = [];
  for (let i = 1; i <= tenor; i++) {
    const last = i === tenor;
    const totalCentavos = last ? total - base * (n - 1n) : base;
    const interestCentavos = last ? interest - interestBase * (n - 1n) : interestBase;
    rows.push({ number: i, dueDate: addMonths(disbursementDate, i), principalCentavos: totalCentavos - interestCentavos, interestCentavos, totalCentavos });
  }
  return rows;
}

export interface Reconciliation {
  principalCentavos: bigint;
  interestCentavos: bigint;
  totalCentavos: bigint;
  reconciled: boolean;
}

/** Exact column sums; reconciled only when every column equals the loan and every row adds up. */
export function reconcile(rows: readonly ScheduleRow[], principal: bigint, interest: bigint): Reconciliation {
  let p = 0n;
  let i = 0n;
  let t = 0n;
  let rowsAddUp = true;
  for (const r of rows) {
    p += r.principalCentavos;
    i += r.interestCentavos;
    t += r.totalCentavos;
    if (r.principalCentavos + r.interestCentavos !== r.totalCentavos) rowsAddUp = false;
  }
  return { principalCentavos: p, interestCentavos: i, totalCentavos: t, reconciled: rowsAddUp && p === principal && i === interest && t === principal + interest };
}

/**
 * Effective annual rate (%), 2 places: the monthly rate m where the instalments' present value equals
 * the net proceeds (bisection on [0, 0.2], 80 iterations, precision 40), annualised ((1+m)^12 − 1) × 100.
 */
export function effectiveAnnualRate(netProceeds: bigint, rows: readonly Pick<ScheduleRow, 'totalCentavos'>[]): string {
  const D = Decimal.clone({ precision: 40 });
  const net = new D(netProceeds.toString());
  const pv = (m: Decimal) => {
    let sum = new D(0);
    let factor = new D(1);
    const step = new D(1).plus(m);
    for (const r of rows) {
      factor = factor.times(step);
      sum = sum.plus(new D(r.totalCentavos.toString()).dividedBy(factor));
    }
    return sum;
  };
  let lo = new D(0);
  let hi = new D('0.2');
  if (pv(hi).greaterThan(net)) throw new RangeError('Effective rate is above 20% a month; outside the supported range');
  if (pv(lo).lessThan(net)) throw new RangeError('Net proceeds exceed the total repaid; no non-negative rate exists');
  for (let k = 0; k < 80; k++) {
    const mid = lo.plus(hi).dividedBy(2);
    if (pv(mid).greaterThan(net)) lo = mid;
    else hi = mid;
  }
  const m = lo.plus(hi).dividedBy(2);
  return new D(1).plus(m).pow(12).minus(1).times(100).toFixed(2, Decimal.ROUND_HALF_UP);
}

export type TermsSource = 'AUTOMATED_DECISION' | 'APPROVER_DECISION';

export interface ApprovedTerms {
  amountCentavos: bigint;
  tenorMonths: number;
  monthlyRatePct: string;
  interestCentavos: bigint;
  totalRepayableCentavos: bigint;
  termsSource: TermsSource;
}

/**
 * The application's approved terms: the latest approver APPROVE decision if there is one, otherwise
 * the requested terms priced by an automated APPROVE decision.
 */
export function approvedTerms(input: {
  requested: { amountCentavos: bigint; tenorMonths: number };
  decision: { outcome: string; grade: Grade | null; terms: { monthlyRatePct: string; interestCentavos: string; totalRepayableCentavos: string } | null } | null;
  latestApproval: {
    action: string;
    amountCentavos: bigint | null;
    tenorMonths: number | null;
    monthlyRatePct: string | null;
    interestCentavos: bigint | null;
    totalRepayableCentavos: bigint | null;
  } | null;
}): ApprovedTerms {
  const a = input.latestApproval;
  if (a && a.action === 'APPROVE') {
    if (a.amountCentavos === null || a.tenorMonths === null || a.monthlyRatePct === null || a.interestCentavos === null || a.totalRepayableCentavos === null) {
      throw new RangeError('Approver decision has no terms');
    }
    return {
      amountCentavos: a.amountCentavos, tenorMonths: a.tenorMonths, monthlyRatePct: a.monthlyRatePct,
      interestCentavos: a.interestCentavos, totalRepayableCentavos: a.totalRepayableCentavos, termsSource: 'APPROVER_DECISION',
    };
  }
  const d = input.decision;
  if (d && d.outcome === 'APPROVE' && d.terms) {
    return {
      amountCentavos: input.requested.amountCentavos, tenorMonths: input.requested.tenorMonths, monthlyRatePct: d.terms.monthlyRatePct,
      interestCentavos: BigInt(d.terms.interestCentavos), totalRepayableCentavos: BigInt(d.terms.totalRepayableCentavos), termsSource: 'AUTOMATED_DECISION',
    };
  }
  throw new RangeError('The application has no approved terms');
}
