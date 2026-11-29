/** Application lifecycle statuses. Later changes add more. */
export enum ApplicationStatus {
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  REFERRED = 'REFERRED',
  DECLINED = 'DECLINED',
  INFO_REQUESTED = 'INFO_REQUESTED',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  DOCUMENTS_SIGNED = 'DOCUMENTS_SIGNED',
  BOOKING_PENDING_CHECK = 'BOOKING_PENDING_CHECK',
  BOOKING_FAILED = 'BOOKING_FAILED',
  BOOKED = 'BOOKED',
  DISBURSED = 'DISBURSED',
}
export const APPLICATION_STATUSES: readonly ApplicationStatus[] = Object.values(ApplicationStatus);

/** Statuses that block a second application for the same applicant and product. */
export const OPEN_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  ApplicationStatus.SUBMITTED,
  ApplicationStatus.APPROVED,
  ApplicationStatus.REFERRED,
  ApplicationStatus.INFO_REQUESTED,
  ApplicationStatus.PENDING_APPROVAL,
  ApplicationStatus.DOCUMENTS_SIGNED,
  ApplicationStatus.BOOKING_PENDING_CHECK,
  ApplicationStatus.BOOKING_FAILED,
  ApplicationStatus.BOOKED,
];

/** Terms version the three consents are captured against, until terms management exists (design D5a). */
export const CONSENT_TERMS_VERSION = 'v3.2';

export type ReasonCode = 'R01' | 'R02' | 'R03' | 'R04' | 'R05' | 'R06' | 'R07' | 'R08' | 'R09' | 'R10';

export interface ReasonCodeEntry {
  code: ReasonCode;
  staffText: string;
  /** Shown to borrowers; never reveals a score. */
  borrowerText: string;
}

const REVIEW = 'Your application needs a review by our credit team.';

/** Reason-code catalogue (design D4). R01–R04 and R09 come from the prototype. */
export const REASON_CODES: readonly ReasonCodeEntry[] = [
  { code: 'R01', staffText: 'Thin or no bureau file', borrowerText: 'We could not confirm enough credit history.' },
  { code: 'R02', staffText: 'Debt-to-income above cap', borrowerText: 'Your current repayments are high compared with your income.' },
  { code: 'R03', staffText: 'Declared income differs from verified income', borrowerText: 'We could not verify the income you declared.' },
  { code: 'R04', staffText: 'Recent missed payment on another loan', borrowerText: 'Your recent repayment history does not meet our requirements.' },
  { code: 'R05', staffText: 'Amount above auto-approval limit', borrowerText: REVIEW },
  { code: 'R06', staffText: 'Score in referral band', borrowerText: REVIEW },
  { code: 'R07', staffText: 'Credit bureau unavailable: routed to manual review', borrowerText: REVIEW },
  { code: 'R08', staffText: 'AML screening unavailable: routed to manual review', borrowerText: REVIEW },
  { code: 'R09', staffText: 'Policy knockout', borrowerText: 'Your application does not meet our lending requirements.' },
  { code: 'R10', staffText: 'Score below minimum', borrowerText: 'Your application does not meet our credit requirements.' },
];

const BY_CODE = new Map(REASON_CODES.map((r) => [r.code, r]));

export function reasonCode(code: ReasonCode): ReasonCodeEntry {
  const entry = BY_CODE.get(code);
  if (!entry) throw new RangeError(`Unknown reason code ${code}`);
  return entry;
}
