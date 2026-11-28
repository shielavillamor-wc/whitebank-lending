export interface CodeEntry<C extends string = string> {
  code: C;
  label: string;
}

export type InfoItem = 'BANK_STATEMENTS_3M' | 'CERTIFICATE_OF_EMPLOYMENT' | 'INCOME_TAX_RETURN';
export const INFO_ITEMS: readonly CodeEntry<InfoItem>[] = [
  { code: 'BANK_STATEMENTS_3M', label: 'Bank statements, last 3 months' },
  { code: 'CERTIFICATE_OF_EMPLOYMENT', label: 'Certificate of employment' },
  { code: 'INCOME_TAX_RETURN', label: 'Latest income tax return' },
];

/** Due periods an officer can give the borrower (prototype: 3 or 5 days). */
export const INFO_REQUEST_DUE_DAYS: readonly number[] = [3, 5];

export type OverrideReason = 'O01' | 'O02' | 'O03' | 'O04' | 'O05' | 'O06';
/** Reasons for a counter-offer or tenor change (the prototype's six). */
export const OVERRIDE_REASONS: readonly CodeEntry<OverrideReason>[] = [
  { code: 'O01', label: 'Verified income supports a higher amount' },
  { code: 'O02', label: 'Strong deposit relationship with the bank' },
  { code: 'O03', label: 'Additional documents reduce risk' },
  { code: 'O04', label: 'Collateral or guarantor offered' },
  { code: 'O05', label: 'Policy exception approved by credit policy' },
  { code: 'O06', label: 'Risk higher than score suggests' },
];

export type CreditDeclineReason = 'D01' | 'D02' | 'D03';
/** Decline reasons shared by the officer's decline recommendation and the approver's decline. */
export const CREDIT_DECLINE_REASONS: readonly CodeEntry<CreditDeclineReason>[] = [
  { code: 'D01', label: 'Insufficient verified income' },
  { code: 'D02', label: 'Debt-to-income above policy' },
  { code: 'D03', label: 'Unable to verify information' },
];

export const codesOf = <C extends string>(list: readonly CodeEntry<C>[]): C[] => list.map((e) => e.code);
