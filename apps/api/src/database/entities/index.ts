import { Applicant } from './applicant.entity';
import { CaseActivity } from './case-activity.entity';
import { DecisionRecord } from './decision-record.entity';
import { LoanApplication } from './loan-application.entity';
import { LoanProduct } from './loan-product.entity';
import { StaffUser } from './staff-user.entity';

export { Applicant, CaseActivity, DecisionRecord, LoanApplication, LoanProduct, StaffUser };
export const ENTITIES = [StaffUser, Applicant, LoanProduct, LoanApplication, CaseActivity, DecisionRecord];
