import Decimal from 'decimal.js';
import { ageOn } from '../age';
import { addOnInterest, formatPeso } from '../money';
import type { ReasonCode } from './catalogue';
import type { RuleSet } from './rule-sets';
import { gradeOf, pdOf, score } from './scorecard';
import type { DecisionInput, DecisionMetrics, DecisionResult, RuleKey, RuleResult } from './types';

export const NOT_CHECKED = 'Not checked';

const d = (v: bigint) => new Decimal(v.toString());
/** Ratio of two centavo amounts; null when the denominator is not positive. */
const ratio = (num: Decimal, den: bigint): Decimal | null => (den > 0n ? num.dividedBy(d(den)) : null);
/** Ratios are compared exactly and recorded rounded half-up to 4 places (design D2). */
const fmtRatio = (r: Decimal | null) => (r === null ? null : r.toFixed(4, Decimal.ROUND_HALF_UP));
const fmtPct = (r: Decimal) => `${r.times(100).toFixed(2, Decimal.ROUND_HALF_UP)}%`;
const byCode = (codes: Iterable<ReasonCode>) => [...new Set(codes)].sort();

const NULL_METRICS: DecisionMetrics = { dtiExisting: null, dtiAfterLoan: null, incomeMismatch: null };

/**
 * The credit decision (ADR 0004): pure and deterministic. Order (design D3): rule results
 * from the data available → knockouts → bureau-unavailable referral → score, triggers, bands.
 */
export function decide(input: DecisionInput, rs: RuleSet): DecisionResult {
  const { applicant, product, bureau, aml } = input;
  const rules: RuleResult[] = [];
  const add = (rule: RuleKey, result: RuleResult['result'], value: string) => rules.push({ rule, result, value });
  const versions = { ruleSetVersion: rs.version, scorecardVersion: rs.scorecard.version };

  // 1. Rules the available data allows.
  const age = ageOn(applicant.dateOfBirth, input.decisionDate);
  add('age', age >= rs.minAge && age <= rs.maxAge ? 'PASS' : 'FAIL', `${age} yrs`);

  if (aml.available) add('sanctions', aml.match ? 'FAIL' : 'PASS', aml.match ? `Match: ${aml.list ?? 'sanctions list'}` : 'Clear');
  else add('sanctions', 'WARN', NOT_CHECKED);

  if (bureau.available) {
    add('existing-default', bureau.existingDefault ? 'FAIL' : 'PASS', bureau.existingDefault ? 'Default reported' : 'None');
    add(
      'bureau-file',
      bureau.fileType === 'FULL' ? 'PASS' : 'WARN',
      `${bureau.fileType}, ${bureau.tradeLines} trade line${bureau.tradeLines === 1 ? '' : 's'}`,
    );
  } else {
    add('existing-default', 'WARN', NOT_CHECKED);
    add('bureau-file', 'WARN', NOT_CHECKED);
  }

  const knockedOut = rules.some((r) => r.result === 'FAIL');

  // 2–4. Unscored paths: a knockout declines; otherwise a missing bureau refers.
  if (knockedOut || !bureau.available) {
    add('dti-after-loan', 'WARN', NOT_CHECKED);
    add('income-mismatch', 'WARN', NOT_CHECKED);
    add('auto-approval-limit', 'WARN', NOT_CHECKED);
    const unscored = { score: null, grade: null, pd: null, metrics: NULL_METRICS, ruleResults: rules, terms: null, ...versions };
    if (knockedOut) return { ...unscored, outcome: 'DECLINE', referralTriggers: [], reasonCodes: ['R09'] };
    const triggers: ReasonCode[] = byCode(aml.available ? ['R07'] : ['R07', 'R08']);
    return { ...unscored, outcome: 'REFER', referralTriggers: triggers, reasonCodes: triggers };
  }

  // 5. Score.
  const income = applicant.verifiedIncomeCentavos ?? applicant.declaredIncomeCentavos;
  const dtiExisting = ratio(d(applicant.obligationsCentavos), income);
  const s = score(
    {
      customerYears: applicant.customerSince ? ageOn(applicant.customerSince, input.decisionDate) : 0,
      bureauFile: bureau.fileType,
      dtiExisting: dtiExisting ?? new Decimal(Infinity),
      existingCustomer: applicant.customerSince !== null,
      recentMissedPayment: bureau.recentMissedPayment,
    },
    rs.scorecard,
  );
  const grade = gradeOf(s);
  const rate = product.rateByGrade[grade];
  const interest = addOnInterest(input.amountCentavos, rate, input.tenorMonths);
  const total = input.amountCentavos + interest;

  const instalment = d(total).dividedBy(input.tenorMonths);
  const dtiAfterLoan = ratio(d(applicant.obligationsCentavos).plus(instalment), income);
  const verified = applicant.verifiedIncomeCentavos;
  // A verified income of zero cannot support the declared income: refer with R03, record no ratio.
  const noVerifiedIncome = verified !== null && verified <= 0n;
  const mismatch =
    verified === null || noVerifiedIncome ? null : Decimal.max(0, ratio(d(applicant.declaredIncomeCentavos - verified), verified)!);

  const triggers: ReasonCode[] = [];
  if (bureau.fileType !== 'FULL') triggers.push('R01');

  const dtiOver = dtiAfterLoan === null || dtiAfterLoan.greaterThan(rs.dtiCap);
  add('dti-after-loan', dtiOver ? 'WARN' : 'PASS', dtiAfterLoan === null ? 'No income' : fmtPct(dtiAfterLoan));
  if (dtiOver) triggers.push('R02');

  const mismatchOver = noVerifiedIncome || (mismatch !== null && mismatch.greaterThan(rs.incomeMismatchCap));
  add(
    'income-mismatch',
    mismatchOver ? 'WARN' : 'PASS',
    noVerifiedIncome ? 'No verified income' : mismatch === null ? 'Not verified' : fmtPct(mismatch),
  );
  if (mismatchOver) triggers.push('R03');

  if (bureau.recentMissedPayment) triggers.push('R04');

  const overLimit = input.amountCentavos > product.autoApprovalLimitCentavos;
  add(
    'auto-approval-limit',
    overLimit ? 'WARN' : 'PASS',
    `${formatPeso(input.amountCentavos)} vs limit ${formatPeso(product.autoApprovalLimitCentavos)}`,
  );
  if (overLimit) triggers.push('R05');

  const belowMinimum = s < rs.bands.decline;
  if (!belowMinimum && s < rs.bands.approve) triggers.push('R06');
  if (!aml.available) triggers.push('R08');

  // 6. Outcome. An AML outage never declines on score.
  const outcome = !aml.available ? 'REFER' : belowMinimum ? 'DECLINE' : triggers.length ? 'REFER' : 'APPROVE';
  const reasonCodes = byCode(belowMinimum ? [...triggers, 'R10'] : triggers);

  return {
    outcome,
    score: s,
    grade,
    pd: pdOf(s),
    metrics: {
      dtiExisting: fmtRatio(dtiExisting),
      dtiAfterLoan: fmtRatio(dtiAfterLoan),
      incomeMismatch: fmtRatio(mismatch),
    },
    ruleResults: rules,
    referralTriggers: outcome === 'REFER' ? byCode(triggers) : [],
    reasonCodes,
    terms: { monthlyRatePct: rate, interestCentavos: interest, totalRepayableCentavos: total },
    ...versions,
  };
}
