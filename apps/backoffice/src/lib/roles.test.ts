import { describe, expect, it } from "vitest";
import type { ApplicationStatus, Role } from "@whitebank/core";
import { actionsFor, canChangeSimulators, canReadDecision, canReplay, canReadReview, navFor, QUEUE_STATUSES } from "./roles";

const ROLES: Role[] = ["LOAN_OFFICER", "APPROVER", "LOAN_OPERATIONS", "LOAN_OPS_SUPERVISOR", "COMPLIANCE"] as Role[];

describe("work queue statuses (design D5)", () => {
  it("maps each role to its statuses", () => {
    expect(QUEUE_STATUSES.LOAN_OFFICER).toEqual(["REFERRED", "INFO_REQUESTED", "APPROVED"]);
    expect(QUEUE_STATUSES.APPROVER).toEqual(["PENDING_APPROVAL"]);
    expect(QUEUE_STATUSES.LOAN_OPERATIONS).toEqual(["APPROVED", "DOCUMENTS_SIGNED", "BOOKING_FAILED", "BOOKED"]);
    expect(QUEUE_STATUSES.LOAN_OPS_SUPERVISOR).toEqual(["BOOKING_PENDING_CHECK"]);
    expect(QUEUE_STATUSES.COMPLIANCE).toBe("ALL");
  });
});

describe("actionsFor (design D7)", () => {
  const table: Array<[ApplicationStatus, Partial<Record<Role, string[]>>]> = [
    ["SUBMITTED", { LOAN_OFFICER: ["RETRY_DECISION"] }],
    ["REFERRED", { LOAN_OFFICER: ["REQUEST_INFO", "RECOMMEND"] }],
    ["INFO_REQUESTED", { LOAN_OFFICER: ["SIMULATE_UPLOAD"] }],
    ["PENDING_APPROVAL", { APPROVER: ["APPROVAL_DECISION"] }],
    ["APPROVED", { LOAN_OFFICER: ["ACCEPT_OFFER"], LOAN_OPERATIONS: ["ACCEPT_OFFER"] }],
    ["DOCUMENTS_SIGNED", { LOAN_OPERATIONS: ["SUBMIT_BOOKING"] }],
    ["BOOKING_PENDING_CHECK", { LOAN_OPS_SUPERVISOR: ["APPROVE_BOOKING"] }],
    ["BOOKING_FAILED", { LOAN_OPERATIONS: ["RETRY_BOOKING"], LOAN_OPS_SUPERVISOR: ["RETRY_BOOKING"] }],
    ["BOOKED", { LOAN_OPERATIONS: ["RETRY_BOOKING"], LOAN_OPS_SUPERVISOR: ["RETRY_BOOKING"] }],
    ["DISBURSED", {}],
    ["DECLINED", {}],
  ] as never;

  it.each(table)("offers the right actions in %s", (status, expected) => {
    for (const role of ROLES) expect(actionsFor(role, status)).toEqual(expected[role] ?? []);
  });

  it("never offers compliance an action", () => {
    for (const [status] of table) expect(actionsFor("COMPLIANCE" as Role, status)).toEqual([]);
  });
});

describe("read rights and navigation", () => {
  it("mirrors the API's read rules", () => {
    expect(ROLES.filter(canReadDecision)).toEqual(["LOAN_OFFICER", "APPROVER", "LOAN_OPERATIONS", "COMPLIANCE"]);
    expect(ROLES.filter(canReplay)).toEqual(["LOAN_OFFICER", "APPROVER", "COMPLIANCE"]);
    expect(ROLES.filter(canReadReview)).toEqual(["LOAN_OFFICER", "APPROVER", "COMPLIANCE"]);
    expect(ROLES.filter(canChangeSimulators)).toEqual(["LOAN_OFFICER", "APPROVER", "LOAN_OPERATIONS", "LOAN_OPS_SUPERVISOR"]);
  });

  it("shows New application to officers only", () => {
    expect(navFor("LOAN_OFFICER" as Role).map((n) => n.label)).toEqual(["Work queue", "Applications", "New application", "Simulators"]);
    expect(navFor("LOAN_OPERATIONS" as Role).map((n) => n.label)).toEqual(["Work queue", "Applications", "Simulators"]);
  });
});
