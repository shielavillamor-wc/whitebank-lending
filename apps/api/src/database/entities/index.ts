import { Applicant } from './applicant.entity';
import { Booking, LoanAccount, LoanOffer, RepaymentInstalment } from './booking.entities';
import { CaseActivity } from './case-activity.entity';
import { DecisionRecord } from './decision-record.entity';
import { LoanApplication } from './loan-application.entity';
import { LoanProduct } from './loan-product.entity';
import { ApprovalDecision, InfoRequest, Recommendation } from './review.entities';
import { StaffUser } from './staff-user.entity';

export { Applicant, ApprovalDecision, Booking, LoanAccount, LoanOffer, RepaymentInstalment, CaseActivity, DecisionRecord, InfoRequest, LoanApplication, LoanProduct, Recommendation, StaffUser };
export type { StoredAnalysis } from './review.entities';
export const ENTITIES = [
  StaffUser, Applicant, LoanProduct, LoanApplication, CaseActivity, DecisionRecord, InfoRequest, Recommendation, ApprovalDecision,
  LoanOffer, Booking, LoanAccount, RepaymentInstalment,
];
