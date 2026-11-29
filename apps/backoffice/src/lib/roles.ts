import { Role } from "@whitebank/core";
import type { ApplicationStatus } from "@whitebank/core";

export const ROLE_LABEL: Record<Role, string> = {
  LOAN_OFFICER: "Loan officer",
  APPROVER: "Approver",
  LOAN_OPERATIONS: "Loan operations",
  LOAN_OPS_SUPERVISOR: "Loan operations supervisor",
  COMPLIANCE: "Compliance",
};

/** Statuses each role works on (design D5). Compliance sees everything. */
export const QUEUE_STATUSES: Record<Role, readonly ApplicationStatus[] | "ALL"> = {
  LOAN_OFFICER: ["REFERRED", "INFO_REQUESTED", "APPROVED"] as ApplicationStatus[],
  APPROVER: ["PENDING_APPROVAL"] as ApplicationStatus[],
  LOAN_OPERATIONS: ["APPROVED", "DOCUMENTS_SIGNED", "BOOKING_FAILED", "BOOKED"] as ApplicationStatus[],
  LOAN_OPS_SUPERVISOR: ["BOOKING_PENDING_CHECK"] as ApplicationStatus[],
  COMPLIANCE: "ALL",
};

export type CaseAction =
  | "RETRY_DECISION"
  | "REQUEST_INFO"
  | "SIMULATE_UPLOAD"
  | "RECOMMEND"
  | "APPROVAL_DECISION"
  | "ACCEPT_OFFER"
  | "SUBMIT_BOOKING"
  | "APPROVE_BOOKING"
  | "RETRY_BOOKING";

/**
 * The actions a role may take in a status (design D7). This only decides what the UI offers;
 * the API enforces every rule and its refusals are shown as returned.
 */
export function actionsFor(role: Role, status: ApplicationStatus): CaseAction[] {
  const is = (...roles: Role[]) => roles.includes(role);
  const { LOAN_OFFICER, APPROVER, LOAN_OPERATIONS, LOAN_OPS_SUPERVISOR } = Role;
  switch (status) {
    case "SUBMITTED":
      return is(LOAN_OFFICER) ? ["RETRY_DECISION"] : [];
    case "REFERRED":
      return is(LOAN_OFFICER) ? ["REQUEST_INFO", "RECOMMEND"] : [];
    case "INFO_REQUESTED":
      return is(LOAN_OFFICER) ? ["SIMULATE_UPLOAD"] : [];
    case "PENDING_APPROVAL":
      return is(APPROVER) ? ["APPROVAL_DECISION"] : [];
    case "APPROVED":
      return is(LOAN_OFFICER, LOAN_OPERATIONS) ? ["ACCEPT_OFFER"] : [];
    case "DOCUMENTS_SIGNED":
      return is(LOAN_OPERATIONS) ? ["SUBMIT_BOOKING"] : [];
    case "BOOKING_PENDING_CHECK":
      return is(LOAN_OPS_SUPERVISOR) ? ["APPROVE_BOOKING"] : [];
    case "BOOKING_FAILED":
    case "BOOKED":
      return is(LOAN_OPERATIONS, LOAN_OPS_SUPERVISOR) ? ["RETRY_BOOKING"] : [];
    default:
      return [];
  }
}

/** Read rights mirrored from the API (it still enforces them). */
export const canReadDecision = (r: Role) => r !== Role.LOAN_OPS_SUPERVISOR;
export const canReplay = (r: Role) => r === Role.LOAN_OFFICER || r === Role.APPROVER || r === Role.COMPLIANCE;
export const canReadReview = (r: Role) => r === Role.LOAN_OFFICER || r === Role.APPROVER || r === Role.COMPLIANCE;
export const canReadApplicants = (r: Role) => r === Role.LOAN_OFFICER || r === Role.APPROVER || r === Role.COMPLIANCE;
export const canChangeSimulators = (r: Role) => r !== Role.COMPLIANCE;
export const isReadOnly = (r: Role) => r === Role.COMPLIANCE;

export interface NavItem {
  href: string;
  label: string;
}

export function navFor(role: Role): NavItem[] {
  return [
    { href: "/queue", label: "Work queue" },
    { href: "/applications", label: "Applications" },
    ...(role === Role.LOAN_OFFICER ? [{ href: "/applications/new", label: "New application" }] : []),
    { href: "/simulators", label: "Simulators" },
  ];
}
