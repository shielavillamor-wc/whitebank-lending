import { Applicant } from './applicant.entity';
import { CaseActivity } from './case-activity.entity';
import { DecisionRecord } from './decision-record.entity';
import { LoanApplication } from './loan-application.entity';
import { LoanProduct } from './loan-product.entity';
import { ApprovalDecision, InfoRequest, Recommendation } from './review.entities';
import { StaffUser } from './staff-user.entity';

export { Applicant, ApprovalDecision, CaseActivity, DecisionRecord, InfoRequest, LoanApplication, LoanProduct, Recommendation, StaffUser };
export type { StoredAnalysis } from './review.entities';
export const ENTITIES = [
  StaffUser, Applicant, LoanProduct, LoanApplication, CaseActivity, DecisionRecord, InfoRequest, Recommendation, ApprovalDecision,
];
