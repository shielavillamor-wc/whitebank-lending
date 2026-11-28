export enum Role {
  LOAN_OFFICER = 'LOAN_OFFICER',
  APPROVER = 'APPROVER',
  LOAN_OPERATIONS = 'LOAN_OPERATIONS',
  LOAN_OPS_SUPERVISOR = 'LOAN_OPS_SUPERVISOR',
  COMPLIANCE = 'COMPLIANCE',
}

export const ALL_ROLES: readonly Role[] = Object.values(Role);

export type Grade = 'A' | 'B' | 'C' | 'D' | 'E';
export const GRADES: readonly Grade[] = ['A', 'B', 'C', 'D', 'E'];
